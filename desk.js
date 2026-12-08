const $=s=>document.querySelector(s),note=s=>$('#notice').textContent=s;
const abi=['function balanceOf(address) view returns(uint256)','function credit(address) view returns(uint256)','function withdraw()','function transfer(address,uint256) returns(bool)','function post(uint128,uint128)','function cancelSale(uint256)','function fill(uint256) payable'];
let state,account,contract,busy=false;
const canvas=$('#sea'),ctx=canvas.getContext('2d');canvas.width=900;canvas.height=440;
for(let j=0;j<73;j++){ctx.beginPath();ctx.strokeStyle=j%9===0?'#b07943':'#356e61';ctx.lineWidth=1.5;for(let x=0;x<900;x+=3){const y=95+j*3.3+50*Math.sin(x/135+j*.038)+28*Math.sin(x/73-j*.026);if(x)ctx.lineTo(x,y);else ctx.moveTo(x,y)}ctx.stroke()}
async function refresh(){
 state=await(await fetch('/state')).json();$('#slots').textContent=state.unlocked;
 const list=$('#orders');list.replaceChildren();
 for(const o of state.sales){const row=document.createElement('article');row.className='row';const label=document.createElement('span');label.textContent='#'+o.id+'　'+o.amount+' TIDE　/　'+o.price+' ETH';const btn=document.createElement('button'),own=o.seller.toLowerCase()===account?.toLowerCase();btn.textContent=own?'撤单':'买入';btn.onclick=()=>act((own?'撤回 ':'买入 ')+label.textContent,()=>own?contract.cancelSale(o.id):contract.fill(o.id,{value:ethers.parseEther(o.price)}));row.append(label,btn);list.append(row)}
 if(!state.sales.length)list.textContent='当前没有挂单。';
 if(contract){const [balance,credit]=await Promise.all([contract.balanceOf(account),contract.credit(account)]);$('#balance').textContent=balance;$('#credit').textContent='待提货款 '+ethers.formatEther(credit)+' ETH'}
}
async function connect(){
 if(!window.ethereum)throw Error('请使用安装了以太坊钱包的浏览器。');
 const p=new ethers.BrowserProvider(window.ethereum);await p.send('eth_requestAccounts',[]);
 if((await p.getNetwork()).chainId!==31337n)throw Error('请切换到本地链 31337。');
 const signer=await p.getSigner();await refresh();if(await p.getCode(state.token)==='0x')throw Error('请核对 RPC 和合约地址。');
 contract=new ethers.Contract(state.token,abi,signer);account=await signer.getAddress();$('#who').textContent=account;$('#connect').textContent='已连接';await refresh();
}
async function act(summary,send){
 if(busy)return;busy=true;try{if(!contract)await connect();if(!confirm(summary+'？网络 Gas 另计。'))return;
 const tx=await send();note('等待链上确认 · '+tx.hash);await tx.wait();note('已确认 · '+tx.hash);await refresh()
 }catch(e){note(e.shortMessage||e.message)}finally{busy=false}
}
$('#connect').onclick=()=>connect().catch(e=>note(e.message));window.ethereum?.on?.('accountsChanged',()=>location.reload());window.ethereum?.on?.('chainChanged',()=>location.reload());
$('#send').onsubmit=e=>{e.preventDefault();try{const f=new FormData(e.target),to=ethers.getAddress(f.get('to')),n=BigInt(f.get('qty'));if(n<1n||to===ethers.ZeroAddress)throw Error('请核对收款地址和数量');act('转给 '+to+' 共 '+n+' TIDE',()=>contract.transfer(to,n))}catch(x){note(x.message)}};
$('#post').onsubmit=e=>{e.preventDefault();try{const f=new FormData(e.target),n=BigInt(f.get('qty')),v=ethers.parseEther(f.get('price'));if(n<1n||v<1n)throw Error('数量与总价须大于零');act('托管 '+n+' TIDE，整单总价 '+ethers.formatEther(v)+' ETH',()=>contract.post(n,v))}catch(x){note(x.message)}};
$('#withdraw').onclick=()=>act('提取全部已成交货款至 '+(account||'当前钱包'),()=>contract.withdraw());
async function poll(){try{await refresh()}catch{note('读取链状态失败，请检查本地节点。')}setTimeout(poll,2500)}poll();
