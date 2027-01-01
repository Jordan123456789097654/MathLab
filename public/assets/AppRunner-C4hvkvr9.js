import{r as g,u as N,a as _,j as b,p as D}from"./index-CMX2UsG3.js";import"./vendor-PY5S7aRQ.js";const M=["ins.adsbygoogle",".adsbygoogle",'iframe[src*="googlesyndication.com"]','iframe[src*="doubleclick.net"]','iframe[src*="adservice.google.com"]','[id^="google_ads_"]','[id*="google-ad"]','[class*="google-ad"]',"[data-ad-slot]","[data-ad-unit]","[data-adunit]",'[id^="div-gpt-ad"]',".dfp-ad",'iframe[src*="amazon-adsystem.com"]','iframe[src*="ads.yahoo.com"]','[id*="adunit"]','[id*="ad-unit"]','[class*="adunit"]','[class*="ad-unit"]','[id*="adSlot"]','[class*="adSlot"]','[id*="ad-slot"]','[class*="ad-slot"]','[id*="adBanner"]','[class*="adBanner"]','[id*="ad-banner"]','[class*="ad-banner"]','[id*="adWrapper"]','[class*="adWrapper"]','[id*="ad-wrapper"]','[class*="ad-wrapper"]','[id*="adContainer"]','[class*="adContainer"]','[id*="ad-container"]','[class*="ad-container"]','div[id*="taboola"]','div[class*="taboola"]','[data-widget-id*="outbrain"]','div[id*="outbrain"]','[class*="sponsored-ad"]','[id*="sponsored-ad"]'],F=400,U="mathlabos-installed-v1",L="mathlabos-appdata-",W=10*1024,B=200*1024,J=10*1024*1024,H=new Set(["__proto__","constructor","prototype"]);function S(e){return typeof e=="string"&&e.length>0&&!H.has(e)}const z=new Set(["storage.get","storage.set","storage.remove","files.pick","notify","net.fetch"]);function K(){try{const e=localStorage.getItem(U);return e?JSON.parse(e):{}}catch{return{}}}function Y(){try{return JSON.parse(localStorage.getItem("mathlabos-sideload-v1")||"{}")}catch{return{}}}function v(e){try{const r=localStorage.getItem(L+e);return r?JSON.parse(r):{}}catch{return{}}}function w(e,r){try{localStorage.setItem(L+e,JSON.stringify(r))}catch{}}function C(e){return e.replace(/<\/script/gi,"<\\/script")}const k=`
var _nativeFetch=window.fetch.bind(window);
window.fetch=function(input,init){
  init=init||{};
  var url=typeof input==='string'?input:(input&&input.url)||String(input);
  var abs;
  try{abs=new URL(url,location.href);}catch(e){return Promise.reject(new TypeError('Could not resolve URL: '+url));}
  if(abs.protocol==='blob:'||abs.protocol==='data:'){return _nativeFetch(input,init);}
  if(abs.hostname==='cdn.jsdelivr.net'||abs.hostname==='raw.githubusercontent.com'){return _nativeFetch(input,init);}
  var method=String(init.method||(input&&input.method)||'GET').toUpperCase();
  var h={};
  var src=init.headers||(input&&input.headers);
  if(src){
    if(typeof Headers!=='undefined'&&src instanceof Headers){src.forEach(function(v,k){h[k]=v;});}
    else if(Array.isArray(src)){src.forEach(function(p){h[p[0]]=String(p[1]);});}
    else{Object.keys(src).forEach(function(k){h[k]=String(src[k]);});}
  }
  var body=null;
  if(init.body!=null){
    if(typeof init.body==='string'){body=init.body;}
    else if(typeof URLSearchParams!=='undefined'&&init.body instanceof URLSearchParams){
      body=init.body.toString();
      if(!h['content-type']&&!h['Content-Type'])h['content-type']='application/x-www-form-urlencoded';
    }
    else{body=String(init.body);}
  }
  return _call('net.fetch',{url:abs.href,method:method,headers:h,body:body}).then(function(r){
    var noBody=[101,204,205,304].indexOf(r.status)>=0;
    return new Response(noBody?null:r.buffer,{status:r.status,statusText:r.statusText,headers:r.headers});
  });
};
`,O="var _p={},_n=1;function _post(m){parent.postMessage(m,'*');}function _call(type,data){return new Promise(function(resolve,reject){var id=String(_n++);_p[id]={resolve:resolve,reject:reject};_post({_sj:true,id:id,type:type,data:data||{}});});}window.addEventListener('message',function(e){var m=e.data;if(!m||!m._sj_reply)return;var cb=_p[m.id];if(!cb)return;delete _p[m.id];if(m.error)cb.reject(new Error(m.error));else cb.resolve(m.result);});",E=(function(){const e=JSON.stringify(M),r=F;return"(function(){var S="+e+";var T="+r+";function w(){for(var i=0;i<S.length;i++){try{var e=document.querySelectorAll(S[i]);for(var j=0;j<e.length;j++)e[j].style.setProperty('display','none','important');}catch(x){}}}var t=null;function s(){if(!t)t=setTimeout(function(){t=null;w();},T);}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',w);else w();new MutationObserver(s).observe(document.documentElement,{childList:true,subtree:true});})();"})();function j(){try{return JSON.parse(localStorage.getItem("mathlabos-shell-v1")??"{}").adblockEnabled!==!1}catch{return!0}}function G(e){const o=j()?"<script>"+E+"<\/script>":"",i="<script>(function(){"+O+k+"})();<\/script>"+o,t=/<head[^>]*>/i.exec(e);if(t){const c=t.index+t[0].length;return e.slice(0,c)+i+e.slice(c)}const d=/<!doctype[^>]*>/i.exec(e);if(d){const c=d.index+d[0].length;return e.slice(0,c)+i+e.slice(c)}return i+e}function X(e){const r=e.includes("files-pick"),o=e.includes("notifications"),i=r?"function(){return _call('files.pick',{});}":"function(){return Promise.reject(new Error('files-pick permission not granted'));}",t=o?"function(t,b){return _call('notify',{title:String(t||''),body:String(b||'')});}":"function(){return Promise.reject(new Error('notifications permission not granted'));}";return O+k+"var sj={storage:{get:function(k){return _call('storage.get',{key:k});},set:function(k,v){return _call('storage.set',{key:k,value:v});},remove:function(k){return _call('storage.remove',{key:k});}},files:{pick:"+i+"},notify:"+t+",window:{close:function(){_post({_sj:true,id:null,type:'window.close',data:{}});}}};window.sj=sj;"}function q(e,r){const o=/<head[^>]*>/i.exec(e);if(o){const t=o.index+o[0].length;return e.slice(0,t)+r+e.slice(t)}const i=/<!doctype[^>]*>/i.exec(e);if(i){const t=i.index+i[0].length;return e.slice(0,t)+r+e.slice(t)}return r+e}function A(e,r){const o=j();let i=String(e.html||"");i.trim()||(i='<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>');const t=String(e.css||"").replace(/<\/style/gi,"<\\/style"),d=C(String(e.js||"")),c="<script>(function(){"+X(Array.isArray(r)?r:[])+"})();<\/script>",u=o?"<script>"+E+"<\/script>":"",a="<style>"+t+"</style>",n=q(i,c+u+a),p="<script>"+d+"<\/script>",y=n.search(/<\/body\s*>/i);return y>=0?n.slice(0,y)+p+n.slice(y):n+p}function x(e,r){const o=j(),i=Array.isArray(r?.permissions)?r.permissions:[],t=i.includes("files-pick"),d=i.includes("notifications"),c=C(e),u=t?"function(){return _call('files.pick',{});}":"function(){return Promise.reject(new Error('files-pick permission not granted'));}",a=d?"function(t,b){return _call('notify',{title:String(t||''),body:String(b||'')});}":"function(){return Promise.reject(new Error('notifications permission not granted'));}";return`<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>*{box-sizing:border-box}body{margin:0;padding:8px;font-family:system-ui,sans-serif;color:#111;background:#fff}</style>
</head><body>
<script>
(function(){
var _p={},_n=1;
function _post(m){parent.postMessage(m,'*');}
function _call(type,data){
  return new Promise(function(resolve,reject){
    var id=String(_n++);
    _p[id]={resolve:resolve,reject:reject};
    _post({_sj:true,id:id,type:type,data:data||{}});
  });
}
window.addEventListener('message',function(e){
  var m=e.data;
  if(!m||!m._sj_reply)return;
  var cb=_p[m.id];
  if(!cb)return;
  delete _p[m.id];
  if(m.error)cb.reject(new Error(m.error));
  else cb.resolve(m.result);
});
var sj={
  storage:{
    get:function(k){return _call('storage.get',{key:k});},
    set:function(k,v){return _call('storage.set',{key:k,value:v});},
    remove:function(k){return _call('storage.remove',{key:k});}
  },
  files:{pick:`+u+`},
  notify:`+a+`,
  window:{close:function(){_post({_sj:true,id:null,type:'window.close',data:{}});}}
};
`+k+(o?E:"")+`try{
  (function(sj){
`+c+`
  })(sj);
}catch(err){
  var pre=document.createElement('pre');
  pre.style.cssText='color:#c0392b;white-space:pre-wrap;word-break:break-all;margin:0;';
  pre.textContent='App error: '+err.message;
  document.body.appendChild(pre);
}
})();
<\/script>
</body></html>`}function l(e,r,o,i){e?.contentWindow&&e.contentWindow.postMessage({_sj_reply:!0,id:r,result:o??null,error:i??null},"*")}const R=/^[a-f0-9]{8,64}$/;let T={};function P(e){R.test(e)&&(clearTimeout(T[e]),T[e]=setTimeout(()=>{_("PUT","/api/appdata/"+e,{data:v(e)}).catch(()=>{})},400))}async function Z(e){if(R.test(e))try{const r=await _("GET","/api/appdata/"+e);r&&r.data&&typeof r.data=="object"&&w(e,r.data)}catch{}}function $(e,r,o,i){const{id:t,type:d,data:c}=r,u=Array.isArray(i?.permissions)?i.permissions:[];if(d==="storage.get"){if(!S(c?.key)){l(e,t,null,"Invalid storage key");return}const a=v(o),n=Object.prototype.hasOwnProperty.call(a,c.key)?a[c.key]:null;l(e,t,n,null)}else if(d==="storage.set"){if(!S(c?.key)){l(e,t,null,"Invalid storage key");return}const a=v(o);if(a[c.key]=c.value,JSON.stringify(a).length>B){l(e,t,null,"Storage limit exceeded (200 KB)");return}w(o,a),P(o),l(e,t,!0,null)}else if(d==="storage.remove"){if(!S(c?.key)){l(e,t,null,"Invalid storage key");return}const a=v(o);delete a[c.key],w(o,a),P(o),l(e,t,!0,null)}else if(d==="files.pick"){if(!u.includes("files-pick")){l(e,t,null,"files-pick permission not granted");return}const a=document.createElement("input");a.type="file",a.addEventListener("cancel",()=>{l(e,t,null,"Cancelled")}),a.onchange=()=>{const n=a.files?.[0];if(!n){l(e,t,null,"No file selected");return}if(n.size>J){l(e,t,null,"File too large (max 10 MB)");return}const p=new FileReader;p.onload=y=>{l(e,t,{name:n.name,type:n.type,size:n.size,dataUrl:y.target.result},null)},p.onerror=()=>l(e,t,null,"Failed to read file"),p.readAsDataURL(n)},a.click()}else if(d==="net.fetch"){const a=String(c?.url||"");console.info("[app-net] request",o,a.slice(0,160)),D(c||{}).then(n=>{console.info("[app-net] response",n?.status,(n?.buffer?.byteLength??-1)+" bytes",a.slice(0,160)),l(e,t,n,null)},n=>{console.error("[app-net] failed",a.slice(0,160),n?.message||n),l(e,t,null,n?.message||"Request failed")})}else if(d==="notify"){if(!u.includes("notifications")){l(e,t,null,"notifications permission not granted");return}const a=String(c.title??"").slice(0,100),n=String(c.body??"").slice(0,500);document.dispatchEvent(new CustomEvent("os-runner-notify",{detail:{appId:o,title:a,body:n}})),l(e,t,!0,null)}}function I({appId:e,windowId:r}){const[o,i]=g.useState("loading"),[t,d]=g.useState(""),[c,u]=g.useState(""),a=g.useRef(null),n=g.useRef(null),{closeWindow:p}=N();return g.useEffect(()=>{if(e.startsWith("sideload:")){const s=Y()[e.slice(9)];if(!s){d("This sideloaded app was removed."),i("error");return}if(n.current={name:s.name,permissions:s.permissions||[]},s.kind==="project"){let m={};try{m=JSON.parse(s.packageContent||"{}")}catch{}u(A(m,n.current.permissions))}else u(s.kind==="html"?G(String(s.html||"")):x(s.code||"",n.current));i("ready");return}const h=K()[e];if(!h){d("App not installed (or was removed)."),i("error");return}let f=!1;return Promise.all([Z(e),_("GET",`/api/store/apps/${encodeURIComponent(e)}/package/${encodeURIComponent(h.version)}`)]).then(([,s])=>{if(f)return;if(s&&s.format==="mathlabos-app-2"){n.current={name:h.name,permissions:s.permissions||[]},u(A(s,n.current.permissions)),i("ready");return}const m=s.manifest||{permissions:s.permissions||[]};n.current=m,u(x(s.code??s.source??"",m)),i("ready")}).catch(s=>{f||(d("Could not load app: "+s.message),i("error"))}),()=>{f=!0}},[e]),g.useEffect(()=>{if(o!=="ready")return;function y(h){const f=a.current;if(!f||!f.contentWindow||h.source!==f.contentWindow)return;const s=h.data;if(!(!s||s._sj!==!0)){try{const m=s.type==="net.fetch"?12582912e-1:W;if(JSON.stringify(s).length>m){l(f,s.id,null,"Message too large");return}}catch{return}if(s.type==="window.close"){p(r);return}if(!z.has(s.type)){l(f,s.id,null,"Unknown message type");return}$(f,s,e,n.current)}}return window.addEventListener("message",y),()=>window.removeEventListener("message",y)},[o,e,r,p]),o==="loading"?b.jsx("div",{className:"os-runner-loading",children:"Loading app…"}):o==="error"?b.jsxs("div",{className:"os-runner-error",children:[b.jsx("div",{className:"os-runner-error-title",children:"App could not be loaded"}),b.jsx("pre",{className:"os-runner-error-msg",children:t})]}):b.jsx("div",{className:"os-runner-container",children:b.jsx("iframe",{ref:a,className:"os-runner-frame",sandbox:"allow-scripts",srcDoc:c,title:"App"})})}export{I as default,Z as loadAppDataFromAccount};
