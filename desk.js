const $=s=>document.querySelector(s),note=s=>$('#notice').textContent=s;
const abi=['function balanceOf(address) view returns(uint256)','function credit(address) view returns(uint256)','function withdraw()','function transfer(address,uint256) returns(bool)','function postGroups(uint128,uint128,uint8)','function cancelSale(uint256)','function sweep(uint256[]) payable'];
let state,account,contract,busy=false;
function route(){
 const page=['mine','market','docs'].includes(location.hash.slice(1))?location.hash.slice(1):'home';
 document.querySelectorAll('[data-page]').forEach(el=>el.hidden=el.dataset.page!==page);
 document.querySelectorAll('nav a').forEach(a=>{if(a.hash==='#'+page)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});window.scrollTo(0,0);
}
onhashchange=route;route();
const field=$('#field'),ctx=field.getContext('2d');field.width=1280;field.height=800;
function point(u,v){const z=Math.exp(-((u-.04)**2*2.4+(v+.05)**2*1.9))*Math.sin(4.8*u-2.9*v+.5)*.85+.14*Math.sin(u*4+v*2);return [650+365*u+176*v,418+120*v-235*z-32*u]}
for(let j=0;j<89;j++){
 const v=-1+j/44;ctx.beginPath();for(let i=0;i<=128;i++){const [x,y]=point(-1.25+i/51.2,v);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)}
 for(let i=128;i>=0;i--){let [x,y]=point(-1.25+i/51.2,v+.023);ctx.lineTo(x,y)}ctx.closePath();ctx.fillStyle='#090a0b';ctx.fill();
 ctx.beginPath();for(let i=0;i<=128;i++){const [x,y]=point(-1.25+i/51.2,v);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)}ctx.strokeStyle='rgba(238,238,238,'+(.32+.57*Math.sin(Math.PI*j/90))+')';ctx.lineWidth=1.55;ctx.stroke();
}
const stripes=$('#stripes');for(let i=0;i<73;i++)stripes.append(document.createElement('i'));
const fmt=n=>BigInt(n).toLocaleString('en-US');
function rank(a,b){
 const d=ethers.parseEther(a.price)*BigInt(b.amount)-ethers.parseEther(b.price)*BigInt(a.amount);
 if(d)return d<0n?-1:1;return BigInt(a.id)<BigInt(b.id)?-1:1;
}
function renderOrders(){
 const list=$('#orders');list.replaceChildren();
 for(const o of [...state.sales].sort(rank)){const row=document.createElement('div');row.className='order';const own=o.seller.toLowerCase()===account?.toLowerCase();
 for(const value of ['#'+o.id,fmt(o.amount)+' TIDE',o.price+' ETH']){const el=document.createElement('span');el.textContent=value;row.append(el)}
 const btn=document.createElement('button');btn.textContent=own?'撤单':'买入';btn.onclick=()=>act(()=>own?['撤回 #'+o.id,()=>contract.cancelSale(o.id)]:purchase([o]));row.append(btn);list.append(row)}
 if(!state.sales.length)list.textContent='当前没有有效挂单。';
}
async function refresh(){
 const data=await(await fetch('/state')).json(),changed=JSON.stringify(data.sales)!==JSON.stringify(state?.sales);
 state=data;if(changed)renderOrders();$('#slots').textContent=fmt(state.unlocked);$('#minted').textContent=fmt(state.minted);const n=state.unlocked/128;$('#tide').textContent='第 '+n+' / 73 潮　·　每潮开放 128 份';[...stripes.children].forEach((el,i)=>el.classList.toggle('open',i<n));
 if(contract){const [b,c]=await Promise.all([contract.balanceOf(account),contract.credit(account)]);$('#balance').textContent=fmt(b);$('#credit').textContent=ethers.formatEther(c)}
}
async function connect(){if(!window.ethereum)throw Error('此浏览器未检测到钱包。请使用支持以太坊钱包的浏览器。');
 const p=new ethers.BrowserProvider(window.ethereum);await p.send('eth_requestAccounts',[]);if((await p.getNetwork()).chainId!==31337n)throw Error('请切换至本地测试链 31337。');await refresh();
 if(await p.getCode(state.token)==='0x')throw Error('合约与本地 RPC 不匹配');const signer=await p.getSigner();account=await signer.getAddress();contract=new ethers.Contract(state.token,abi,signer);$('#connect').textContent=account.slice(0,6)+'…'+account.slice(-4);renderOrders();await refresh()}
async function act(plan){if(busy)return;busy=true;try{if(!contract)await connect();const [summary,send]=plan();if(!confirm(summary+'\n网络 Gas 另计。确认提交？'))return;const tx=await send();note('已提交 · '+tx.hash);await tx.wait();note('已确认 · '+tx.hash);await refresh()}catch(e){note(e.shortMessage||e.message)}finally{busy=false}}
$('#connect').onclick=()=>connect().catch(e=>note(e.message));for(const ev of ['accountsChanged','chainChanged'])window.ethereum?.on?.(ev,()=>location.reload());
function purchase(rows){const total=rows.reduce((n,r)=>n+ethers.parseEther(r.price),0n),units=rows.reduce((n,r)=>n+BigInt(r.amount),0n),ids=rows.map(r=>r.id);return ['买入 '+ids.length+' 组，共 '+fmt(units)+' TIDE，合计 '+ethers.formatEther(total)+' ETH。订单 '+ids.join(', '),()=>contract.sweep(ids,{value:total})]}
$('#sweepBtn').onclick=()=>act(()=>{const n=Number($('#sweepN').value);if(!Number.isInteger(n)||n<1||n>100)throw Error('扫货组数应在 1–100 之间');const rows=state.sales.filter(o=>o.seller.toLowerCase()!==account.toLowerCase()).sort(rank).slice(0,n);if(rows.length!==n)throw Error('可买挂单仅有 '+rows.length+' 组，请调整数量。');return purchase(rows)});
$('#send').onsubmit=e=>{e.preventDefault();act(()=>{const f=new FormData(e.target),to=ethers.getAddress(f.get('to')),n=BigInt(f.get('qty'));if(to===ethers.ZeroAddress||n<=0n)throw Error('收款地址或数量有误');return ['转给 '+to+'　'+fmt(n)+' TIDE',()=>contract.transfer(to,n)]})};
function quote(){const f=new FormData($('#post')),g=BigInt(f.get('groups')),n=BigInt(f.get('qty')),v=ethers.parseEther(f.get('price'));if(g<1n||g>100n||n<1n||v<1n)throw Error('请核对数量和价格');return {g,n,v,summary:g+' 组 × '+n+' TIDE，共 '+fmt(g*n)+' TIDE，总报价 '+ethers.formatEther(g*v)+' ETH'}}
$('#post').oninput=()=>{try{$('#postSum').textContent=quote().summary}catch{$('#postSum').textContent='填写数量与价格后核对总额'}};
$('#post').onsubmit=e=>{e.preventDefault();act(()=>{const {g,n,v,summary}=quote();return [summary,()=>contract.postGroups(n,v,g)]})};
$('#withdraw').onclick=()=>act(()=>['提取全部已成交货款至 '+account,()=>contract.withdraw()]);
$('#slotids').oninput=()=>$('#cmd').textContent='node client.mjs mine '+$('#slotids').value;
$('#mineBtn').onclick=async()=>{try{const slots=$('#slotids').value.split(',').map(s=>/^\d+$/.test(s.trim())?Number(s):-1);
 if(!slots.length||slots.length>4||slots.some(n=>n<0||n>=state.unlocked))throw Error('请选择已开放的叶位，每批最多四个');
 if(!confirm('在本机 GPU 上挖叶位 '+slots.join(', ')+'，由本地 CLI 支付测试 Gas？'))return;
 const r=await fetch('/mining',{method:'POST',headers:{'Content-Type':'application/json','X-TID-Local':'1'},body:JSON.stringify({slots})});const j=await r.json();if(!r.ok)throw Error(j.error);$('#job').textContent=j.message}catch(e){$('#job').textContent=e.message}};
async function poll(){try{await refresh();const j=await(await fetch('/mining')).json();$('#mineBtn').disabled=j.running;if(!$('#mineBtn').matches(':focus')||j.running)$('#job').textContent=j.message}catch{note('读取节点失败，请检查本地服务。')}setTimeout(poll,2500)}poll();
