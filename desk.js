const publicSite=document.documentElement.dataset.network==='mainnet';
const $=s=>document.querySelector(s),note=s=>$('#notice').textContent=s;
const abi=['function balanceOf(address) view returns(uint256)','function credit(address) view returns(uint256)','function withdraw()','function transfer(address,uint256) returns(bool)','function postGroups(uint128,uint128,uint8)','function cancelSale(uint256)','function sweep(uint256[]) payable'];
let state,account,contract,busy=false;
function route(){
 const rankings=publicSite && location.hash==='#miners';
 const page=rankings?'holders':(publicSite?['market','docs','holders','launchpad']:['market','docs']).includes(location.hash.slice(1))?location.hash.slice(1):'home';
 if(publicSite && page==='holders')setLedgerMode(rankings);
 document.querySelectorAll('[data-page]').forEach(el=>el.hidden=el.dataset.page!==page);
 document.querySelectorAll('nav a').forEach(a=>{if(a.hash==='#'+page||(page==='holders'&&a.hash==='#miners'))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});window.scrollTo(0,0);
}
onhashchange=route;route();
const field=$('#field'),ctx=field.getContext('2d');field.width=1280;field.height=800;
function point(u,v){const z=Math.exp(-((u-.04)**2*2.4+(v+.05)**2*1.9))*Math.sin(4.8*u-2.9*v+.5)*.85+.14*Math.sin(u*4+v*2);return [650+365*u+176*v,418+120*v-235*z-32*u]}
for(let j=0;j<89;j++){
 const v=-1+j/44;ctx.beginPath();for(let i=0;i<=128;i++){const [x,y]=point(-1.25+i/51.2,v);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)}
 for(let i=128;i>=0;i--){let [x,y]=point(-1.25+i/51.2,v+.023);ctx.lineTo(x,y)}ctx.closePath();ctx.fillStyle='#090a0b';ctx.fill();
 ctx.beginPath();for(let i=0;i<=128;i++){const [x,y]=point(-1.25+i/51.2,v);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)}ctx.strokeStyle='rgba(238,238,238,'+(.32+.57*Math.sin(Math.PI*j/90))+')';ctx.lineWidth=1.55;ctx.stroke();
}
const stripes=$('#stripes');if(stripes)for(let i=0;i<73;i++)stripes.append(document.createElement('i'));
const fmt=n=>BigInt(n).toLocaleString('en-US');
function rank(a,b){
 const d=ethers.parseEther(a.price)*BigInt(b.amount)-ethers.parseEther(b.price)*BigInt(a.amount);
 if(d)return d<0n?-1:1;return BigInt(a.id)<BigInt(b.id)?-1:1;
}
function renderOrders(){
 if(publicSite)return;
 const list=$('#orders');list.replaceChildren();
 for(const o of [...state.sales].sort(rank)){const row=document.createElement('div');row.className='order';const own=o.seller.toLowerCase()===account?.toLowerCase();
 for(const value of ['#'+o.id,fmt(o.amount)+' TIDE',o.price+' ETH']){const el=document.createElement('span');el.textContent=value;row.append(el)}
 const btn=document.createElement('button');btn.textContent=own?'Cancel':'Buy';btn.onclick=()=>act(()=>own?['Cancel order #'+o.id,()=>contract.cancelSale(o.id)]:purchase([o]));row.append(btn);list.append(row)}
 if(!state.sales.length)list.textContent='No open listings.';
}
async function refresh(){
 const data=await(await fetch(publicSite?'/state.json':'/state',{cache:'no-store'})).json(),changed=JSON.stringify(data.sales)!==JSON.stringify(state?.sales);
 const lotsChanged=JSON.stringify([data.localLots,data.offers])!==JSON.stringify([state?.localLots,state?.offers]);
 if(!publicSite && !state && data.nextSlot<data.unlocked){$('#slotids').value=data.nextSlot;$('#cmd').textContent='node client.mjs mine '+data.nextSlot}
 state=data;if(publicSite)renderPublic(state);else if(lotsChanged)renderLots();if(changed)renderOrders();$('#slots').textContent=fmt(state.unlocked);$('#minted').textContent=fmt(state.minted);if(!publicSite){const n=state.unlocked/128;$('#tide').textContent='Tide '+n+' / 73 · 128 lots per tide';[...stripes.children].forEach((el,i)=>el.classList.toggle('open',i<n));}
 if(contract && !document.hidden)await walletBalances();
}
let walletVersion=0,authorizedAddress=null,wrongNetwork=false,switching=false;
function walletChanged(){window.dispatchEvent(new Event('tid-wallet-change'))}
const walletButton=$('#connect');
function walletLabel(amount){
 walletButton.textContent=account.slice(0,6)+'…'+account.slice(-4)+' · '+amount+' TIDE';
}
async function walletBalances(){
 const current=contract;
 try{
  const [b,c]=await Promise.all([current.balanceOf(account),current.credit(account)]);
  if(contract!==current)return;
  $('#balance').textContent=fmt(b);$('#credit').textContent=ethers.formatEther(c);walletLabel(fmt(b));
 }catch(e){if(contract===current){walletLabel('—');$('#balance').textContent='—';$('#credit').textContent='—';note('Wallet balance unavailable. Retrying…')}}
}
async function connect(interactive=true){
 const version=++walletVersion,provider=window.ethereum;
 if(publicSite&&$('#portfolio').open)$('#portfolio').close();
 account=null;contract=null;authorizedAddress=null;wrongNetwork=false;walletChanged();walletButton.title='';$('#balance').textContent='—';$('#credit').textContent='—';
 walletButton.disabled=true;walletButton.textContent=interactive?'Connecting…':'Connect wallet';
 try{
  if(!provider){if(interactive)throw Error('Open this page in an Ethereum wallet browser.');return}
  let accounts=await provider.request({method:'eth_accounts'});
  if(!accounts.length&&interactive){
   switching=true;
   try{accounts=await provider.request({method:'eth_requestAccounts'})}finally{switching=false}
  }
  if(version!==walletVersion||!accounts.length)return;
  authorizedAddress=ethers.getAddress(accounts[0]);
  const target=publicSite?'0x1':'0x7a69';
  const chain=await provider.request({method:'eth_chainId'});
  if(version!==walletVersion)return;
  wrongNetwork=BigInt(chain)!==BigInt(target);
  if(wrongNetwork){
   walletChanged();
   if(!interactive||!publicSite)throw Error(publicSite?'Switch to Ethereum mainnet':'Switch to local chain 31337');
   switching=true;walletButton.textContent='Confirm network switch…';
   try{await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:target}]})}
   finally{switching=false}
   if(version!==walletVersion)return;
   wrongNetwork=BigInt(await provider.request({method:'eth_chainId'}))!==BigInt(target);
   if(wrongNetwork)throw Error('Select Ethereum mainnet in your wallet.');
   accounts=await provider.request({method:'eth_accounts'});
   if(!accounts.length)throw Error('Reconnect your wallet.');
   authorizedAddress=ethers.getAddress(accounts[0]);
  }
  const p=new ethers.BrowserProvider(provider);
  if(!publicSite&&!state)await refresh();
  const token=publicSite?'0xA5e5D8239144c7dFf50A5e75C414b9AC79C44b8f':state.token;
  if(await p.getCode(token)==='0x')throw Error('Contract unavailable on this network');
  const signer=await p.getSigner(accounts[0]);
  if(version!==walletVersion)return;
  account=accounts[0];contract=new ethers.Contract(token,abi,signer);
  walletLabel('…');walletButton.title=account;walletChanged();note('');await walletBalances();
 }catch(e){if(version===walletVersion){walletButton.title=e.shortMessage||e.message;walletButton.textContent=wrongNetwork?'Switch to Ethereum mainnet':'Connect wallet';note(walletButton.title)}throw e}
 finally{if(version===walletVersion){walletButton.disabled=false;if(!account&&!walletButton.title)walletButton.textContent='Connect wallet';if(state)renderOrders();walletChanged()}}
}
async function act(plan){if(busy)return;busy=true;try{if(!contract)await connect();const [summary,send]=plan();if(!confirm(summary+'\nNetwork gas is additional. Submit?'))return;const tx=await send();note('Submitted · '+tx.hash);await tx.wait();note('Confirmed · '+tx.hash);await refresh()}catch(e){note(e.shortMessage||e.message)}finally{busy=false}}
walletButton.onclick=()=>{if(account&&publicSite){openPortfolio();return}connect().catch(()=>{})};
for(const ev of ['accountsChanged','chainChanged'])window.ethereum?.on?.(ev,()=>{if(!switching)connect(false).catch(()=>{})});
if(publicSite)connect(false).catch(()=>{});
function purchase(rows){const subtotal=rows.reduce((n,r)=>n+ethers.parseEther(r.price),0n),fee=rows.reduce((n,r)=>n+ethers.parseEther(r.price)/50n,0n),total=subtotal+fee,units=rows.reduce((n,r)=>n+BigInt(r.amount),0n),ids=rows.map(r=>r.id);return ['Buy '+ids.length+' groups for '+fmt(units)+' TIDE, total '+ethers.formatEther(total)+' ETH including '+ethers.formatEther(fee)+' ETH buyer fee. Gas is separate. Orders: '+ids.join(', '),()=>contract.sweep(ids,{value:total})]}
if(!publicSite){
$('#sweepBtn').onclick=()=>act(()=>{const n=Number($('#sweepN').value);if(!Number.isInteger(n)||n<1||n>100)throw Error('Choose between 1 and 100 groups.');const rows=state.sales.filter(o=>o.seller.toLowerCase()!==account.toLowerCase()).sort(rank).slice(0,n);if(rows.length!==n)throw Error('Available groups: '+rows.length+'. Choose a smaller sweep.');return purchase(rows)});
$('#send').onsubmit=e=>{e.preventDefault();act(()=>{const f=new FormData(e.target),to=ethers.getAddress(f.get('to')),n=BigInt(f.get('qty'));if(to===ethers.ZeroAddress||n<=0n)throw Error('Invalid recipient or quantity.');return ['Send to '+to+'　'+fmt(n)+' TIDE',()=>contract.transfer(to,n)]})};
function quote(){const f=new FormData($('#post')),g=BigInt(f.get('groups')),n=BigInt(f.get('qty')),v=ethers.parseEther(f.get('price'));if(g<1n||g>100n||n<1n||v<1n)throw Error('Check quantity and price.');return {g,n,v,summary:g+' groups × '+n+' TIDE, total '+fmt(g*n)+' TIDE for '+ethers.formatEther(g*v)+' ETH; seller receives '+ethers.formatEther(g*(v-v/50n))+' ETH after the 2% market fee'}}
$('#post').oninput=()=>{try{$('#postSum').textContent=quote().summary}catch{$('#postSum').textContent='Enter a quantity and price to see the total.'}};
$('#post').onsubmit=e=>{e.preventDefault();act(()=>{const {g,n,v,summary}=quote();return [summary,()=>contract.postGroups(n,v,g)]})};
$('#withdraw').onclick=()=>act(()=>['Withdraw all proceeds to '+account,()=>contract.withdraw()]);
}
if(publicSite){
 async function update(){try{await refresh()}catch{document.documentElement.dataset.chainStatus='delayed';document.querySelector('#sync').textContent='Chain update unavailable. Retrying…'}setTimeout(update,15000)}
 update();
}else{
$('#slotids').oninput=()=>$('#cmd').textContent='node client.mjs mine '+$('#slotids').value;
const autoMine=$('#autoMine');
autoMine.onchange=()=>{for(const id of ['#slotLabel','#slotids'])$(id).hidden=autoMine.checked};
async function miningRequest(body){
 const r=await fetch('/mining',{method:'POST',headers:{'Content-Type':'application/json','X-TID-Local':'1'},body:JSON.stringify(body)});
 const j=await r.json();if(!r.ok)throw Error(j.error);$('#job').textContent=j.message;return j;
}
$('#mineBtn').onclick=async()=>{try{
 const continuous=autoMine.checked;
 const slots=continuous?[]:$('#slotids').value.split(',').map(s=>/^\d+$/.test(s.trim())?Number(s):-1);
 if(slots.length>4||slots.some(n=>n<0||n>=state.unlocked))throw Error('Choose up to four unlocked slots.');
 if(!confirm(continuous?'Start continuous full-speed GPU mining using local test gas until you press Stop?':'Mine these slots using local test gas?'))return;
 await miningRequest({slots,continuous});$('#mineBtn').disabled=true;$('#stopBtn').hidden=false;
}catch(e){$('#job').textContent=e.message}};
$('#stopBtn').onclick=()=>miningRequest({action:'stop'}).catch(e=>note(e.message));
async function poll(){try{await refresh();const j=await(await fetch('/mining')).json();$('#device').textContent=j.devices.length?'GPU · '+j.devices.join(' / '):'No compatible OpenCL GPU detected.';$('#mineBtn').disabled=j.running||!j.devices.length;$('#stopBtn').hidden=!j.running;autoMine.disabled=j.running;$('#job').textContent=j.message}catch{note('Node unavailable. Check the local service.')}setTimeout(poll,1200)}poll();
}
let lotPending=false;
async function lotAction(action,slot,price,sequence){
 if(lotPending)return;
 if(action!=='cancel'){try{if(ethers.parseEther(price)<=0n)throw Error()}catch{note('Enter a positive price in ETH.');return}}
 const summary=action==='buy'?'Buy with the local test buyer account. The new lot key stays on this machine.':action==='sell'?'List with the local lot key. Sale proceeds go to the local CLI payout account.':'Cancel the listing using the local lot key.';
 if(!confirm(summary+'\nLot #'+slot+(price?' · Listed at '+price+' test ETH. Buyer pays '+ethers.formatEther(ethers.parseEther(price)+ethers.parseEther(price)/50n)+' ETH before gas. Seller receives '+ethers.formatEther(ethers.parseEther(price)-ethers.parseEther(price)/50n)+' ETH.':'')+'\nSubmit?'))return;
 lotPending=true;try{note('Submitting lot transaction…');const r=await fetch('/lot',{method:'POST',headers:{'Content-Type':'application/json','X-TID-Local':'1'},body:JSON.stringify({action,slot,price,sequence})});const j=await r.json();if(!r.ok)throw Error(j.error);note(j.message);await refresh()}catch(e){note(e.message)}finally{lotPending=false}
}
function renderLots(){
 const mine=$('#lots'),market=$('#lotOffers');mine.replaceChildren();market.replaceChildren();
 for(const slot of state.localLots){
  const active=state.offers.find(o=>o.slot===slot),line=document.createElement('div'),label=document.createElement('strong'),price=document.createElement('input'),button=document.createElement('button');
  line.className='lotline';label.textContent='Lot #'+slot;price.placeholder='Total price in ETH';price.setAttribute('aria-label','Listing price for lot '+slot);price.inputMode='decimal';
  button.textContent=active?'Cancel listing':'List lot';button.onclick=()=>lotAction(active?'cancel':'sell',slot,active?'':price.value);line.append(label);if(!active)line.append(price);line.append(button);mine.append(line)
 }
 for(const o of state.offers){
  const line=document.createElement('div'),button=document.createElement('button');line.className='lotline';line.append('Lot #'+o.slot+' · 1,000 TIDE · '+o.price+' test ETH');button.textContent='Buy lot';button.onclick=()=>lotAction('buy',o.slot,o.price,o.sequence);line.append(button);market.append(line)
 }
 if(!state.localLots.length)mine.textContent='No unredeemed lots in this local miner.';
 if(!state.offers.length)market.textContent='No lots listed.';
}
