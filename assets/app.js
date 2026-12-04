(function(){
'use strict';
const D=window.ENoseData,E=window.ENoseEngine,$=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reasonText={accepted:'参考证据充分，且满足逻辑充分条件。',boundary:'同一离散证据对应多个等级，保留不确定性。',unseen:'建模参考表未覆盖此证据组合，暂不判级。',insufficient_support:'参考类支持数不足，暂不生成等级证书。',no_cut_covered:'参考类纯，但未命中充分条件割集。',conflicting_rules:'规则结论冲突，需要追加检测。'};
const regionText={POS:'参考正域',BND:'边界域',NEG:'负域',UNSEEN:'未见证据'};
const regionClass={POS:'positive',BND:'boundary',NEG:'negative',UNSEEN:'unseen'};
let dataset='test',windows=[],results=[],selected=1389,tab='rough',page=0,uploaded=null,uploadedHash=null,busy=false;
const perPage=10,cache=new Map();
function notice(message,error=false){const n=$('#notice');n.hidden=!message;n.classList.toggle('error',error);n.textContent=message;}
function dataContext(){return uploadedHash&&dataset==='upload'?{...D,sourceHash:uploadedHash}:D;}
function diagnose(w){return E.diagnose(w,dataContext());}
function setDataset(value,minute){
 dataset=value;$('#dataset').value=value;
 windows=value==='upload'?uploaded:value==='test'?D.windows.filter(w=>w.minute>=1389):value==='train'?D.windows.filter(w=>w.minute<=1388):D.windows;
 results=windows.map(w=>{if(value==='upload')return diagnose(w);if(!cache.has(w.minute))cache.set(w.minute,diagnose(w));return cache.get(w.minute);});
 selected=minute!==undefined&&windows.some(w=>w.minute===minute)?minute:windows[0].minute;page=Math.floor(windows.findIndex(w=>w.minute===selected)/perPage);
 $('#filter').value='all';$('#sample-search').value='';
 $('#metric-total').textContent=windows.length.toLocaleString('zh-CN');$('#metric-range').textContent='经过分钟 '+windows[0].minute+'—'+windows.at(-1).minute;
 const accepted=results.filter(r=>r.decision!=='拒绝判定').length;
 $('#metric-accepted').textContent=accepted.toLocaleString('zh-CN');$('#metric-refused').textContent=(windows.length-accepted).toLocaleString('zh-CN');$('#metric-coverage').innerHTML=(accepted/windows.length*100).toFixed(2)+'<em>%</em>';
 $('#table-description').textContent=value==='upload'?'上传文件的实际诊断结果':value==='test'?'后 20% 时间段，保持模型冻结':value==='train'?'建模数据回代，仅验证推理分支，不是独立测试':'完整监测序列，包含建模与测试段';
 $('#dataset-note').textContent=value==='test'?'测试段真实标签全部为变质，不能据此评估四等级泛化性能。统计极值不等于气体浓度，机理候选不等于已证实根因。':value==='upload'?'当前文件仅在浏览器中处理，未上传至服务器。使用已冻结模型，文件应来自相同通道与标定条件，每次包含完整分钟窗口。':'当前包含建模数据，回代结果不用于评价泛化性能。真实边界域与未见证据均可拒判，两种原因分别记录。';
 renderSelected();renderTable();
}
function getSelected(){const i=windows.findIndex(w=>w.minute===selected);return {w:windows[i],r:results[i]};}
function selectMinute(minute){selected=minute;renderSelected();renderTable();}
function renderSelected(){
 const {w,r}=getSelected(),rough=r.rough_set_evidence,accepted=r.decision!=='拒绝判定';
 $('#sample-id').textContent=r.sample_id;$('#decision').textContent=r.decision;$('#decision-panel').classList.toggle('refused',!accepted);$('#decision-icon').textContent=accepted?'✓':'?';
 $('#decision-reason').textContent=reasonText[r.logic_evidence.reason];
 $('#decision-meta').innerHTML='<span>证据支持 <b>'+rough.support+'</b></span><span>命中割集 <b>'+r.logic_evidence.steps.length+'</b></span>';
 $('#current-minute').textContent='当前窗口 M'+String(selected).padStart(4,'0')+' · '+w.count+' 条原始记录';
 renderChart();renderEvidence();
}
function renderChart(){
 const c=$('#channel').value,ww=760,hh=225,left=54,right=24,top=16,bottom=34,pw=ww-left-right,ph=hh-top-bottom;
 let lo=Infinity,hi=-Infinity;for(const w of windows){lo=Math.min(lo,w.values[c]);hi=Math.max(hi,w.values[c]);}const spread=hi-lo||Math.max(1,Math.abs(hi)*.05);lo-=spread*.08;hi+=spread*.08;
 const first=windows[0].minute,last=windows.at(-1).minute;
 const x=m=>left+(m-first)/(last-first||1)*pw,y=v=>top+(hi-v)/(hi-lo)*ph;
 const sampleStep=Math.max(1,Math.floor(windows.length/850));const plotted=windows.filter((w,i)=>i%sampleStep===0||i===windows.length-1);
 const line=plotted.map((w,i)=>(i?'L':'M')+x(w.minute).toFixed(2)+','+y(w.values[c]).toFixed(2)).join(' ');
 const area=line+' L'+x(last)+','+(top+ph)+' L'+x(first)+','+(top+ph)+' Z';
 const {w}=getSelected();let grid='';for(let i=0;i<4;i++){const v=lo+(hi-lo)*i/3,yy=y(v);grid+='<line x1="'+left+'" y1="'+yy+'" x2="'+(ww-right)+'" y2="'+yy+'" stroke="#e9eff1" stroke-dasharray="3 4"/><text x="'+(left-9)+'" y="'+(yy+4)+'" text-anchor="end" font-size="11" fill="#8b9ca4">'+(Math.abs(v)>100?v.toFixed(0):v.toFixed(1))+'</text>';}
 for(let i=0;i<5;i++){const m=Math.round(first+(last-first)*i/4);grid+='<text x="'+x(m)+'" y="'+(hh-10)+'" text-anchor="middle" font-size="11" fill="#8b9ca4">'+m+'</text>';}
 $('#signal-chart').innerHTML='<svg id="timeseries" viewBox="0 0 '+ww+' '+hh+'" preserveAspectRatio="none" role="img" tabindex="0" aria-label="'+esc(c)+'时序曲线。点击或按左右方向键选择窗口"><defs><linearGradient id="signalFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#0a8f7a" stop-opacity=".16"/><stop offset="100%" stop-color="#0a8f7a" stop-opacity="0"/></linearGradient></defs>'+grid+'<path d="'+area+'" fill="url(#signalFill)"/><path d="'+line+'" fill="none" stroke="#188a79" stroke-width="1.8" vector-effect="non-scaling-stroke"/><line x1="'+x(selected)+'" x2="'+x(selected)+'" y1="'+top+'" y2="'+(top+ph)+'" stroke="#749b93" stroke-dasharray="4 4"/><circle cx="'+x(selected)+'" cy="'+y(w.values[c])+'" r="4.5" fill="#087c72" stroke="white" stroke-width="2"/></svg>';
 $('#chart-unit').textContent=c==='Temperature'?'温度（°C）':c==='Humidity'?'相对湿度（%）':'原始读数（未标定）';
 $('#timeseries').onclick=event=>{const rect=event.currentTarget.getBoundingClientRect(),px=(event.clientX-rect.left)/rect.width*ww,target=first+(Math.max(0,Math.min(pw,px-left))/pw)*(last-first);selectMinute(windows.reduce((best,w)=>Math.abs(w.minute-target)<Math.abs(best.minute-target)?w:best,windows[0]).minute);};
 $('#timeseries').onkeydown=event=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();const i=windows.findIndex(w=>w.minute===selected);selectMinute(windows[Math.max(0,Math.min(windows.length-1,i+(event.key==='ArrowLeft'?-1:1)))].minute);$('#timeseries').focus();}};
}
function renderEvidence(){
 const {w,r}=getSelected(),e=r.rough_set_evidence,l=r.logic_evidence,g=r.graph_evidence;let html='';
 if(tab==='rough'){
  html='<div class="evidence-topline"><h3>证据的认知分域</h3><span class="badge '+regionClass[e.region]+'">'+regionText[e.region]+'</span></div><div class="evidence-columns"><div><div class="code-strip">('+e.key.join(', ')+')</div><div class="label-row"><span>等价类 <b>'+esc(e.equivalence_class||'无匹配')+'</b></span><span>支持数 <b>'+e.support+'</b></span></div><div class="region-pills">'+[1,2,3,4].map(k=>'<span class="badge '+regionClass[e.per_grade_region[k]]+'">'+E.grades[k]+' · '+regionText[e.per_grade_region[k]]+'</span>').join('')+'</div><p class="evidence-caption">参考标签组成：'+(Object.entries(e.label_counts).map(([k,v])=>E.grades[k]+' '+v+' 个').join('，')||'未见参考组合')+'。支持数为参考窗口数，不是独立实验次数。</p><details class="member-details"><summary>查看参考成员与原始行定位</summary><p>参考经过分钟：'+(e.members.join(', ')||'无')+'<br>源流水号范围：'+w.raw_rows.join('—')+'</p></details></div><div class="channel-grid">'+E.features.map(c=>'<div class="channel-cell '+(e.discrete[c]===0?'low':e.discrete[c]===2?'high':'')+'"><span>'+esc(c)+'</span><strong>'+w.values[c].toFixed(2)+'</strong><small>分箱 '+e.discrete[c]+' / '+(e.discrete[c]===0?'低':e.discrete[c]===2?'高':'中')+'</small></div>').join('')+'</div></div>';
  if(e.suggested_measurements)html+='<div class="callout">证据不足时追加检测：'+e.suggested_measurements.map(esc).join('；')+'。不会因单通道高响应而强制判级。</div>';
 }else if(tab==='logic'){
  html='<div class="evidence-topline"><h3>从事实到充分条件</h3><span class="mono">'+l.steps.length+' 条规则触发</span></div><div class="trace-step"><span class="trace-node">1</span><div><h4>由测量与冻结阈值生成事实</h4><p>最低箱生成 L，最高箱生成 H，中间箱不生成极值事实。</p></div></div><div class="fact-list">'+l.facts.map(f=>'<span>'+esc(f)+'</span>').join('')+'</div><div class="trace-step"><span class="trace-node">2</span><div><h4>'+esc(l.certificate_step.emitted?'生成 '+l.certificate_step.emitted:'未生成等级证书')+'</h4><p>参考类 '+esc(e.equivalence_class||'无匹配')+'，支持数 '+e.support+'，门槛 ≥ 3。'+(e.region==='BND'?'标签冲突，不能以多数票冒充充分条件。':'')+'</p></div></div><div class="trace-step"><span class="trace-node">3</span><div><h4>匹配最小割集并前向推理</h4><p>'+esc(reasonText[l.reason])+'</p></div></div>'+l.steps.map(s=>'<div class="rule-card"><b>'+esc(s.cut_id)+' / '+esc(s.rule_id)+'</b><p>'+s.premises.map(esc).join(' AND ')+' ⇒ '+esc(s.conclusion)+'</p></div>').join('');
  if(!l.steps.length)html+='<div class="callout">没有完整的充分前提，结论保持“拒绝判定”。缺少证据不等于食品正常，也不使用“否定即失败”推断优等级。</div>';
  html+='<details class="member-details"><summary>逐属性阈值与事实来源</summary><div class="table-wrap"><table><thead><tr><th>属性</th><th>均值</th><th>阈值</th><th>事实</th></tr></thead><tbody>'+l.measurement_steps.map(s=>'<tr><td>'+esc(s.source)+'</td><td>'+s.value.toFixed(4)+'</td><td>'+s.thresholds.map(v=>v.toFixed(4)).join(' / ')+'</td><td>'+esc(s.fact||'中间箱')+'</td></tr>').join('')+'</tbody></table></div></details>';
 }else{
  html='<div class="evidence-topline"><h3>异常的可能传播路径</h3><span class="mono">14 节点 / 9 有据连边</span></div>';
  if(g.triggered===false)html+='<div class="callout neutral">当前'+esc(r.decision)+'，未触发机理溯源。只有明确判定变质时，才启动异常路径与根因候选排序。</div>'+graphSVG([],[]);
  else html+='<div class="rank-grid"><div class="graph-host">'+graphSVG(g.anomalies,g.ranking[0]?Object.values(g.ranking[0].paths):[])+'</div><div class="table-wrap"><table class="ranking-table"><thead><tr><th>候选机制</th><th>路径长</th><th>中间出度</th><th>覆盖</th></tr></thead><tbody>'+g.ranking.map((q,i)=>'<tr><td>'+(i+1)+'. '+esc(q.candidate)+'</td><td>'+q.mean_distance.toFixed(1)+'</td><td>'+q.intermediate_outdegree_sum+'</td><td>'+q.coverage+'</td></tr>').join('')+'</tbody></table><p class="evidence-caption">先比平均最短路径，再比中间节点出度和，最后比较覆盖数。</p></div></div><p class="rank-path">首位候选路径：'+(g.ranking[0]?Object.values(g.ranking[0].paths).map(p=>p.map(esc).join(' → ')).join('；'):'无可达候选')+'</p><div class="unreachable">骨架图上不可达：'+(g.unreachable.map(esc).join('、')||'无')+'。保留解释缺口，不补造连边。</div>';
  html+='<p class="evidence-caption">路径仅代表文献支持的可能机制。ADC 未标定为浓度，候选排序不能证明实际腐败根因。</p>';
 }
 html+='<div class="model-info">输入 '+(dataset==='upload'?'上传CSV':'公开数据 V1')+' · 经过分钟 '+selected+' · 源流水号 '+w.raw_rows.join('—')+' · 种子 20261204<br>模型 SHA256 '+esc(D.summary.model_sha256)+'</div>';
 $('#evidence-body').innerHTML=html;
}
function graphSVG(anomalies=[],paths=[]){
 const positions={'温度条件':[70,40],'湿度条件':[320,40],'微生物活动':[70,105],'蛋白代谢':[70,170],'含氮挥发物':[200,170],'含硫挥发物':[70,235],'Mq-135':[330,170],'Mq-137':[200,235],'Mq-136':[70,300],'Mq-138':[200,300],'Mq-2':[330,235],'Mq-3':[330,300],'Mq-4':[70,360],'Mq-5':[200,360]};
 const active=new Set(paths.flatMap(p=>p.slice(1).map((n,i)=>p[i]+'|'+n)));
 let svg='<svg viewBox="0 0 420 405" role="img" aria-label="14节点有向机理骨架，绿色为首位候选路径"><defs><marker id="graph-arrow'+tab+'" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6" fill="#8ea7ad"/></marker></defs>';
 for(const e of D.graph.edges){const a=positions[e.source],b=positions[e.target],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy),sx=a[0]+dx/len*35,sy=a[1]+dy/len*17,tx=b[0]-dx/len*39,ty=b[1]-dy/len*19;svg+='<line x1="'+sx+'" y1="'+sy+'" x2="'+tx+'" y2="'+ty+'" stroke="'+(active.has(e.source+'|'+e.target)?'#098673':'#c0cdd2')+'" stroke-width="'+(active.has(e.source+'|'+e.target)?2.3:1.3)+'" marker-end="url(#graph-arrow'+tab+')"><title>'+esc(e.basis)+' ['+e.reference+']</title></line>';}
 for(const [n,[x,y]] of Object.entries(positions)){const isA=anomalies.includes(n),isPath=paths.some(p=>p.includes(n));svg+='<g><rect x="'+(x-45)+'" y="'+(y-15)+'" width="90" height="30" rx="6" fill="'+(isPath?'#e7f6ef':isA?'#fcf2df':'#f3f6f8')+'" stroke="'+(isPath?'#76b9a5':isA?'#dfc48b':'#dce5e9')+'"/><text x="'+x+'" y="'+(y+4)+'" text-anchor="middle" fill="#4e6873" font-size="11" font-family="Microsoft YaHei, sans-serif">'+esc(n)+'</text></g>';}
 return svg+'</svg>';
}
function filtered(){const f=$('#filter').value,q=$('#sample-search').value.trim().toUpperCase();return results.filter(r=>(f==='all'||f==='accepted'&&r.decision!=='拒绝判定'||f==='refused'&&r.decision==='拒绝判定'||f==='boundary'&&r.rough_set_evidence.region==='BND')&&(!q||r.sample_id.includes(q)||String(r.timestamp.split(':')[1])===q));}
function renderTable(){
 const list=filtered();page=Math.max(0,Math.min(page,Math.ceil(list.length/perPage)-1));const showing=list.slice(page*perPage,(page+1)*perPage);
 $('#sample-rows').innerHTML=showing.length?showing.map(r=>{const e=r.rough_set_evidence,minute=Number(r.timestamp.split(':')[1]);return '<tr data-minute="'+minute+'" class="'+(selected===minute?'selected':'')+'"><td><button class="row-id" aria-label="查看'+r.sample_id+'">'+r.sample_id+'</button></td><td>'+minute+'</td><td><span class="badge '+(r.decision==='拒绝判定'?'boundary':'positive')+'">'+r.decision+'</span></td><td><span class="badge '+regionClass[e.region]+'">'+regionText[e.region]+'</span></td><td>'+e.support+'</td><td class="mono">'+(r.logic_evidence.steps.map(s=>s.cut_id).join('，')||'—')+'</td></tr>';}).join(''):'<tr><td colspan="6" class="empty">没有符合筛选条件的窗口</td></tr>';
 $('#sample-rows').querySelectorAll('tr[data-minute]').forEach(tr=>tr.onclick=()=>selectMinute(Number(tr.dataset.minute)));
 $('#page-info').textContent=list.length?'显示 '+(page*perPage+1)+'—'+Math.min((page+1)*perPage,list.length)+' / '+list.length+' 个窗口':'0 个窗口';$('#prev-page').disabled=page===0;$('#next-page').disabled=(page+1)*perPage>=list.length;
}
function showView(v){document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!==v);document.querySelectorAll('.nav').forEach(el=>el.classList.toggle('active',el.dataset.view===v));$('#view-label').textContent={workspace:'诊断工作台',mechanism:'规则与机理',research:'实验与文献'}[v];history.replaceState(null,'','#'+v);}
function download(content,name,type){const u=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);}
function renderCuts(){const grade=Number($('#cut-grade').value);$('#cut-list').innerHTML=D.faults.cuts.filter(c=>c.grade===grade).map(c=>'<div class="rule-card"><b>'+c.cut_id+'</b><p>'+c.events.map(esc).join(' AND ')+' ⇒ GRADE_'+grade+'</p></div>').join('');}
function initialize(){
 $('.brand').onclick=event=>{event.preventDefault();showView('workspace');};
 $('#channel').innerHTML=E.features.map(c=>'<option value="'+c+'"'+(c==='Mq-137'?' selected':'')+'>'+c+'</option>').join('');
 document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>showView(b.dataset.view));
 document.querySelectorAll('[data-case]').forEach(b=>b.onclick=()=>{notice('');showView('workspace');setDataset(Number(b.dataset.case)<1389?'train':'test',Number(b.dataset.case));});
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;document.querySelectorAll('[data-tab]').forEach(t=>{t.classList.toggle('active',t===b);t.setAttribute('aria-selected',String(t===b));});renderEvidence();});
 $('#dataset').onchange=e=>{notice('');setDataset(e.target.value);};$('#channel').onchange=renderChart;
 $('#filter').onchange=()=>{page=0;renderTable();};$('#sample-search').oninput=()=>{page=0;renderTable();};
 $('#prev-page').onclick=()=>{page--;renderTable();};$('#next-page').onclick=()=>{page++;renderTable();};
 $('#export-csv').onclick=()=>download(E.csv(results),'diagnosis_output.csv','text/csv;charset=utf-8');
 $('#export-json').onclick=()=>download(JSON.stringify(getSelected().r,null,2),getSelected().r.sample_id+'_diagnosis.json','application/json;charset=utf-8');
 $('#download-template').onclick=()=>{const w=D.windows.find(w=>w.minute===1389);download(['sl no,minutes,'+E.features.join(','),[1,1389,...E.features.map(c=>w.values[c])].join(',')].join('\r\n'),'sensor_template.csv','text/csv;charset=utf-8');};
 $('#upload').onchange=async event=>{
  const file=event.target.files[0];if(!file||busy)return;busy=true;notice('正在读取并验证 CSV…');
  try{if(file.size>15*1024*1024)throw new Error('文件超过15MB，请按批次拆分后上传');const buffer=await file.arrayBuffer();const text=new TextDecoder('utf-8',{fatal:true}).decode(buffer),parsed=E.parseCSV(text);let hash='unavailable';if(window.crypto?.subtle){const digest=await crypto.subtle.digest('SHA-256',buffer);hash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');}
   uploaded=parsed.windows;uploadedHash=hash;let opt=$('#dataset option[value="upload"]');if(!opt){opt=document.createElement('option');opt.value='upload';$('#dataset').appendChild(opt);}opt.textContent='上传文件 · '+uploaded.length+' 个窗口';
   setDataset('upload');notice('已在本地诊断 '+parsed.rawCount.toLocaleString('zh-CN')+' 条记录，生成 '+uploaded.length+' 个窗口。'+(hash==='unavailable'?'当前浏览器无法计算数据SHA256，导出中已明确标记。':''));
  }catch(error){notice('未导入：'+error.message,true);}finally{busy=false;event.target.value='';}
 };
 $('#cut-grade').onchange=renderCuts;renderCuts();$('#full-graph').innerHTML=graphSVG();
 $('#edge-list').innerHTML='<div class="table-wrap"><table class="edge-table"><thead><tr><th>传播边</th><th>可能机制依据</th><th>来源</th></tr></thead><tbody>'+D.graph.edges.map(e=>'<tr><td>'+esc(e.source)+' → '+esc(e.target)+'</td><td>'+esc(e.basis)+'</td><td><a href="#research" data-reference="true">'+esc(e.reference)+'</a></td></tr>').join('')+'</tbody></table></div>';
 $('#edge-list').querySelectorAll('[data-reference]').forEach(a=>a.onclick=()=>showView('research'));
 $('#toy-table').innerHTML='<div class="table-wrap"><table><thead><tr><th>样本</th><th>S1</th><th>S2</th><th>S3</th><th>等级</th><th>粗投影状态</th></tr></thead><tbody>'+D.toy.table.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+r.S1+'</td><td>'+r.S2+'</td><td>'+r.S3+'</td><td>'+r.label+'</td><td><span class="badge '+([2,3].includes(i)?'boundary':'positive')+'">'+([2,3].includes(i)?'边界域':'正域')+'</span></td></tr>').join('')+'</tbody></table></div>';
 $('#reference-list').innerHTML=D.references.map(r=>'<article class="ref-card"><b>['+r.id+']</b><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">'+esc(r.citation)+'</a><p>支持内容：'+esc(r.use)+'。核验日期：'+esc(r.verified_date)+'</p></article>').join('');
 setDataset('test',1389);const initial=location.hash.slice(1);if(['workspace','mechanism','research'].includes(initial))showView(initial);
 window.ENoseApp={getState:()=>({dataset,selected,tab,count:results.length,results}),selectMinute,setDataset};
}
initialize();
})();
