const $=s=>document.querySelector(s),dialog=$("#config"),form=$("#form"),input=$("#message"),messages=$("#messages"),welcome=$("#welcome"),activity=$("#activity");
let responseId=sessionStorage.getItem("jarvis_response_id")||null,busy=false;
let history=JSON.parse(localStorage.getItem("jarvis_history")||"[]");
const cfg=()=>({url:sessionStorage.getItem("jarvis_url")||"",token:sessionStorage.getItem("jarvis_token")||""});
function status(ok,label){$("#dot").classList.toggle("ok",ok);$("#status").textContent=label;}
function add(role,text){history.push({role,text});localStorage.setItem("jarvis_history",JSON.stringify(history.slice(-80)));welcome.hidden=true;const row=document.createElement("div");row.className="msg "+role;const av=document.createElement("div");av.className="avatar";av.textContent=role==="user"?"YOU":"J";const b=document.createElement("div");b.className="bubble";b.textContent=text;row.append(av,b);messages.append(row);row.scrollIntoView({block:"end",behavior:"smooth"});return b;}
function connect(){const c=cfg();if(!c.url||!c.token){status(false,"Setup required");dialog.showModal();return;}fetch(c.url.replace(/\/$/,"")+"/health").then(r=>r.json()).then(d=>status(!!d.ok,"Agent "+(d.ok?"reachable":"unavailable"))).catch(()=>status(false,"Agent unavailable"));}
$("#settings").onclick=()=>dialog.showModal();
$("#save").onclick=()=>{const u=$("#url").value.trim().replace(/\/$/,""),t=$("#token").value.trim();if(u&&t){sessionStorage.setItem("jarvis_url",u);sessionStorage.setItem("jarvis_token",t);status(false,"Checking…");setTimeout(connect,0);}};
$("#url").value=cfg().url;$("#token").value=cfg().token;
function renderHistory(){for(const item of history){const row=document.createElement("div");row.className="msg "+item.role;const av=document.createElement("div");av.className="avatar";av.textContent=item.role==="user"?"YOU":"J";const b=document.createElement("div");b.className="bubble";b.textContent=item.text;row.append(av,b);messages.append(row);}if(history.length)welcome.hidden=true;}
renderHistory();
$("#new").onclick=()=>{messages.replaceChildren();welcome.hidden=false;responseId=null;sessionStorage.removeItem("jarvis_response_id");history=[];localStorage.removeItem("jarvis_history");activity.textContent="";};
document.querySelectorAll("[data-prompt]").forEach(b=>b.onclick=()=>{input.value=b.dataset.prompt;send();});
async function send(){if(busy)return;const message=input.value.trim();if(!message)return;const c=cfg();if(!c.url||!c.token){dialog.showModal();return;}input.value="";input.style.height="auto";add("user",message);busy=true;$("#send").disabled=true;activity.textContent="JARVIS is thinking…";
try{const r=await fetch(c.url+"/v1/chat",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+c.token},body:JSON.stringify({message,...(responseId?{previous_response_id:responseId}:{})})});const d=await r.json();if(!r.ok)throw Error(d.error||"Request failed ("+r.status+")");responseId=d.response_id||responseId;if(responseId)sessionStorage.setItem("jarvis_response_id",responseId);add("assistant",d.reply||"No response returned.");activity.textContent=(d.activity||[]).map(x=>x.tool.replaceAll("_"," ")+" · "+x.status).join("  |  ");status(true,"Connected");}
catch(e){add("assistant","I couldn't complete that request: "+e.message);activity.textContent="Check the connection settings and Worker configuration.";status(false,"Connection error");}
finally{busy=false;$("#send").disabled=false;input.focus();}}
form.addEventListener("submit",e=>{e.preventDefault();send();});
input.addEventListener("input",()=>{input.style.height="auto";input.style.height=Math.min(input.scrollHeight,170)+"px";});
input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}});
connect();