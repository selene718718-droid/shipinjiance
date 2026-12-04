/* Deterministic browser port of agent.py. All rules run locally. */
(function(root){
'use strict';
const sensors=['Mq-2','Mq-3','Mq-4','Mq-5','Mq-135','Mq-136','Mq-137','Mq-138'];
const features=[...sensors,'Temperature','Humidity'];
const fields=['sample_id','timestamp','decision','rough_set_evidence','logic_evidence','graph_evidence','provenance'];
const grades={1:'优',2:'良',3:'合格',4:'变质'};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function traceGraph(anomalies,graph){
 const adj=Object.fromEntries(graph.nodes.map(n=>[n,[]]));graph.edges.forEach(e=>adj[e.source].push(e.target));
 Object.values(adj).forEach(a=>a.sort(cmp));
 const covered=new Set(),ranking=[];
 for(const c of ['温度条件','湿度条件','微生物活动','蛋白代谢','含氮挥发物','含硫挥发物']){
  const paths={},q=[[c]];let idx=0;
  while(idx<q.length){const path=q[idx++],u=path.at(-1);if(anomalies.includes(u)&&!paths[u])paths[u]=path;for(const v of adj[u])if(!path.includes(v))q.push([...path,v]);}
  const pp=Object.values(paths);if(!pp.length)continue;
  Object.keys(paths).forEach(v=>covered.add(v));
  ranking.push({candidate:c,mean_distance:pp.reduce((s,p)=>s+p.length-1,0)/pp.length,intermediate_outdegree_sum:pp.reduce((s,p)=>s+p.slice(1,-1).reduce((v,n)=>v+adj[n].length,0),0),coverage:pp.length,paths});
 }
 ranking.sort((a,b)=>a.mean_distance-b.mean_distance||a.intermediate_outdegree_sum-b.intermediate_outdegree_sum||b.coverage-a.coverage||cmp(a.candidate,b.candidate));
 return {anomalies,ranking,unreachable:anomalies.filter(a=>!covered.has(a)).sort(cmp),interpretation:'机理候选排序，不是已证实的因果根因；异常指ADC偏离，气体浓度方向未标定'};
}
function diagnose(w,data,minSupport=3){
 const model=data.model,discrete={};
 for(const c of features){const v=w.values[c];if(typeof v!=='number'||!Number.isFinite(v))throw new Error('属性 '+c+' 缺失或不是有限数值');discrete[c]=model.thresholds[c].filter(t=>v>=t).length;}
 const key=model.reduct.map(c=>discrete[c]);
 const ec=model.classes.find(e=>e.key.every((v,i)=>v===key[i]));
 const labels=ec?Object.keys(ec.label_counts).map(Number):[],support=ec?Object.values(ec.label_counts).reduce((a,b)=>a+b,0):0;
 const region=!ec?'UNSEEN':labels.length>1?'BND':'POS';
 const per_grade_region=Object.fromEntries([1,2,3,4].map(k=>[k,!ec?'UNSEEN':!labels.includes(k)?'NEG':labels.length===1?'POS':'BND']));
 const rough={discrete,key,equivalence_class:ec?.id||null,members:ec?.members||[],label_counts:ec?.label_counts||{},region,per_grade_region,support};
 const facts=features.filter(c=>discrete[c]===0||discrete[c]===model.thresholds[c].length).map(c=>c+(discrete[c]===0?'_L':'_H'));
 const certificate=region==='POS'&&support>=minSupport?'CERT_'+labels[0]:null;if(certificate)facts.push(certificate);facts.sort(cmp);
 const steps=data.faults.cuts.filter(c=>c.events.every(e=>facts.includes(e))).map(c=>({rule_id:'RULE_'+c.cut_id,cut_id:c.cut_id,premises:c.events,conclusion:'GRADE_'+c.grade}));
 const conclusions=[...new Set(steps.map(s=>Number(s.conclusion.slice(-1))))].sort();
 const decision=conclusions.length===1?'判定'+grades[conclusions[0]]:'拒绝判定';
 const reason=conclusions.length===1?'accepted':conclusions.length>1?'conflicting_rules':region==='BND'?'boundary':region==='UNSEEN'?'unseen':support<minSupport?'insufficient_support':'no_cut_covered';
 if(reason!=='accepted')rough.suggested_measurements=[...features.filter(c=>!model.reduct.includes(c)),'独立TVC培养复核','重复采样和通道校准'];
 const logic={facts,measurement_steps:features.map(c=>({source:c,value:w.values[c],thresholds:model.thresholds[c],bin:discrete[c],fact:facts.find(f=>f===c+'_H'||f===c+'_L')||null})),certificate_step:{equivalence_class:rough.equivalence_class,labels,support,minimum_support:minSupport,emitted:certificate},steps,reason,conclusions};
 const anomalies=sensors.filter(c=>facts.includes(c+'_L')||facts.includes(c+'_H'));
 const graph=conclusions.length===1&&conclusions[0]===4?traceGraph(anomalies,data.graph):{triggered:false,reason:'仅判定变质时启动溯源'};
 return {sample_id:'M'+String(w.minute).padStart(4,'0'),timestamp:'elapsed_minute:'+w.minute,decision,rough_set_evidence:rough,logic_evidence:logic,graph_evidence:graph,provenance:{data_sha256:data.sourceHash||data.summary.data_sha256,model_sha256:data.summary.model_sha256,seed:20261204,raw_rows:w.raw_rows}};
}
function parseCSV(text){
 text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(quoted)quoted=false;else if(cell==='')quoted=true;else throw new Error('CSV引号位置不正确');}
  else if(c===','&&!quoted){row.push(cell);cell='';}
  else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v.trim()!==''))rows.push(row);row=[];cell='';}
  else cell+=c;
 }
 if(quoted)throw new Error('CSV含未闭合引号');
 if(cell!==''||row.length){row.push(cell);if(row.some(v=>v.trim()!==''))rows.push(row);}
 if(rows.length<2)throw new Error('CSV至少需要表头和一条测量记录');
 const header=rows.shift().map(h=>h.trim());if(new Set(header).size!==header.length)throw new Error('CSV表头有重复列');
 const required=['sl no','minutes',...features];for(const c of required)if(!header.includes(c))throw new Error('缺少必需列：'+c);
 const ids=new Set();const parsed=rows.map((r,i)=>{
  if(r.length!==header.length)throw new Error('第'+(i+2)+'行列数与表头不一致');const record={};
  required.forEach(c=>{const v=r[header.indexOf(c)].trim();if(v===''||!Number.isFinite(Number(v)))throw new Error('第'+(i+2)+'行 '+c+' 为空或不是有效数值');record[c]=Number(v);});
  if(!Number.isInteger(record.minutes)||record.minutes<0)throw new Error('minutes须为非负整数分钟');
  if(!Number.isInteger(record['sl no'])||record['sl no']<1)throw new Error('sl no须为正整数');
  if(ids.has(record['sl no']))throw new Error('sl no重复：'+record['sl no']);ids.add(record['sl no']);return record;
 });
 parsed.sort((a,b)=>a.minutes-b.minutes||a['sl no']-b['sl no']);
 const groups=new Map();for(const r of parsed){if(!groups.has(r.minutes))groups.set(r.minutes,[]);groups.get(r.minutes).push(r);}
 const windows=[];
 for(const [minute,rs] of groups){const values={};for(const c of features){let sum=0,correction=0;for(const r of rs){const y=r[c]-correction,t=sum+y;correction=(t-sum)-y;sum=t;}values[c]=sum/rs.length;}
  windows.push({minute,values,raw_rows:[rs[0]['sl no'],rs.at(-1)['sl no']],count:rs.length});}
 return {windows,rawCount:parsed.length};
}
function csv(results){return '\uFEFF'+[fields.join(','),...results.map(r=>fields.map(f=>{let v=typeof r[f]==='object'?JSON.stringify(r[f]):r[f];return '"'+String(v).replaceAll('"','""')+'"';}).join(','))].join('\r\n');}
root.ENoseEngine={sensors,features,fields,grades,diagnose,traceGraph,parseCSV,csv};
if(typeof module!=='undefined')module.exports=root.ENoseEngine;
})(typeof window!=='undefined'?window:globalThis);
