(() => {
 const registry='0x2aBa65ce5616d979E336C2b910617c4c74692db9';
 const tide='0xa5e5d8239144c7dff50a5e75c414b9ac79c44b8f';
 const storageKey='tid73:market:1:pending';
 const closedCards=new Map();
 let snapshot,selected=tide,limit=24,working=false,loading=false,checking=false,seen='',walletSeen='';
 const el=id=>document.getElementById(id);
 function selectAction(sell){
  el('post').hidden=!sell;
  el('send').hidden=sell;
  el('showSell').setAttribute('aria-pressed',String(sell));
  el('showTransfer').setAttribute('aria-pressed',String(!sell));
 }
 el('showSell').onclick=()=>selectAction(true);
 el('showTransfer').onclick=()=>selectAction(false);
 const status=msg=>{el('marketStatus').textContent=msg};
 const eth=v=>ethers.formatEther(BigInt(v));
 const symbol=()=>snapshot?.assets[selected]?.symbol||'';
 const listingBook=()=>Object.values(snapshot?.assets[selected]?.orders||{});
 const node=(tag,txt,cls)=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n};
 function pending(){try{return JSON.parse(localStorage.getItem(storageKey)||'[]')}catch{return []}}
 function lockSet(){return new Set(pending().filter(t=>t.asset===selected).flatMap(t=>t.ids))}
 function sortPrice(a,b){
  const delta=BigInt(a.wei)*BigInt(b.amount)-BigInt(b.wei)*BigInt(a.amount);
  return delta<0n?-1:delta>0n?1:Number(BigInt(a.id)-BigInt(b.id));
 }
 function unitPrice(o){
  const whole=BigInt(o.wei)/BigInt(o.amount);
  return whole?eth(whole):'<0.000000000000000001';
 }
 function assetContract(){
  if(!contract)throw Error('Connect an Ethereum mainnet wallet.');
  return new ethers.Contract(selected,abi,contract.runner);
 }
 function eligibleOrders(){
  const locked=lockSet();
  return listingBook().filter(o=>o.seller.toLowerCase()!==account?.toLowerCase()&&!locked.has(o.id)).sort(sortPrice).slice(0,100);
 }
 function updateSweep(){
  const eligible=eligibleOrders(),slider=el('sweepN');
  const count=Math.min(eligible.length,Math.max(1,Number(slider.value)));
  slider.max=String(Math.max(1,eligible.length));slider.value=String(count||1);
  slider.disabled=working||eligible.length<2;
  const rows=eligible.slice(0,count),ids=new Set(rows.map(o=>String(o.id)));
  const total=rows.reduce((v,o)=>v+BigInt(o.wei)+BigInt(o.wei)/50n,0n);
  const units=rows.reduce((v,o)=>v+BigInt(o.amount),0n);
  el('sweepCount').textContent=count+' / '+eligible.length;
  el('sweepQuote').textContent=count?fmt(units)+' '+symbol()+' · '+eth(total)+' ETH':'No available groups';
  slider.setAttribute('aria-valuetext',count+' groups');
  el('sweepBtn').disabled=working||!count;
  for(const card of el('orders').querySelectorAll('[data-order]'))card.classList.toggle('sweepPick',ids.has(card.dataset.order));
  return rows;
 }
 el('sweepN').oninput=updateSweep;
 let fillAsset='',fillStart=0,fillHead='',fillSignature='';
 const pageSize=10;

 function renderFills(asset){
  const rows=asset.recent,head=rows[0]?.id||'';
  const sameAsset=fillAsset===selected;
  const added=sameAsset&&fillHead&&head!==fillHead?rows.findIndex(f=>f.id===fillHead):0;
  if(!sameAsset)fillStart=0;
  else if(fillStart&&added>0)fillStart+=added;
  fillStart=Math.max(0,Math.min(fillStart,rows.length-1));
  fillHead=head;fillAsset=selected;
  const visible=rows.slice(fillStart,fillStart+pageSize);
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const signature=JSON.stringify([zone,selected,fillStart,rows.length,visible]);
  if(signature===fillSignature)return;
  fillSignature=signature;
  el('fillTimeHeading').textContent=zone?'Time ('+zone.replaceAll('_',' ')+')':'Local time';
  el('fillUnits').textContent='Amount ('+asset.symbol+')';
  const fills=el('marketFills');
  const oldPositions=new Map(Array.from(fills.children,r=>[r.dataset.id,r.offsetTop]));
  fills.replaceChildren();
  for(const [i,f] of visible.entries()){
   const row=node('tr','','fillRow');row.dataset.id=f.id;
   const time=node('time','Time unavailable');
   if(f.timestamp){
    const clock=localTimestamp(f.timestamp);
    time.dateTime=clock.iso;time.title=clock.date+' '+clock.time+' '+clock.zone;
    time.replaceChildren(node('span',clock.date),node('span',clock.time));
   }
   const when=node('td',''),amount=node('td',fmt(f.amount)),total=node('td','');
   when.append(time);
   const link=explorer('tx',f.tx,eth(f.wei));
   link.setAttribute('aria-label',eth(f.wei)+' ETH · View transaction');
   total.append(link);row.append(when,amount,total);fills.append(row);
   if(added>0&&fillStart===0&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const prior=oldPositions.get(f.id);
    const dy=prior===undefined?-row.offsetHeight:prior-row.offsetTop;
    row.animate([{transform:'translateY('+dy+'px)',opacity:i<added?0:1},{transform:'translateY(0)',opacity:1}],{duration:240,easing:'ease-out'});
   }
  }
  if(!rows.length){const row=node('tr',''),cell=node('td','No confirmed sales yet.');cell.colSpan=3;row.append(cell);fills.append(row)}
  el('fillPager').hidden=rows.length<=pageSize;
  el('fillPrev').disabled=fillStart===0;el('fillNext').disabled=fillStart+pageSize>=rows.length;
  el('fillPage').textContent=(fillStart+1)+'–'+Math.min(fillStart+pageSize,rows.length)+' of '+rows.length;
 }
 el('fillPrev').onclick=()=>{fillStart=Math.max(0,fillStart-pageSize);renderFills(snapshot.assets[selected])};
 el('fillNext').onclick=()=>{fillStart+=pageSize;renderFills(snapshot.assets[selected])};
 function render(){
  if(!snapshot)return;
  const asset=snapshot.assets[selected];
  if(!asset)return;
  renderPicker();
  const locked=lockSet(),list=listingBook().sort(sortPrice);
  el('assetCards').replaceChildren();
  const ranked=Object.entries(snapshot.assets).sort(([a,x],[b,y])=>{
   const difference=BigInt(y.volumeWei)-BigInt(x.volumeWei);
   return difference>0n?1:difference<0n?-1:a.localeCompare(b);
  });
  for(const [index,[address,data]] of ranked.entries()){
   const offers=Object.values(data.orders);
   const floor=offers.reduce((best,o)=>!best||sortPrice(o,best)<0?o:best,null);
   const button=node('button','','assetTile');button.disabled=working;
   button.setAttribute('aria-pressed',String(address===selected));
   const counts=node('span','','marketCounts');
   for(const [label,value] of [['Groups sold',data.filled],['Open groups',offers.length]]){
    const stat=node('span','');
    stat.append(node('small',label),node('b',fmt(value)));
    counts.append(stat);
   }
   button.append(node('small','Rank #'+(index+1)),node('strong',data.symbol),counts,node('small','Lowest ask per token'),node('b',floor?unitPrice(floor)+' ETH':'—'),
    node('small','Lifetime volume'),node('b',eth(data.volumeWei)+' ETH'));
   button.onclick=()=>chooseToken(address);el('assetCards').append(button);
  }
  el('bookTitle').textContent=asset.symbol+' listings';
  const grid=el('orders');grid.replaceChildren();
  if(!list.length)grid.append(node('p','No open listings for '+asset.symbol+'.'));
  for(const o of list.slice(0,limit)){
   const card=node('article','','listingCard'),own=o.seller===account?.toLowerCase(),held=locked.has(o.id);
   card.dataset.order=o.id;card.append(node('small','GROUP #'+o.id),node('h4',fmt(o.amount)+' '+asset.symbol),
    node('strong',eth(o.wei)+' ETH'),node('small',unitPrice(o)+' ETH per token'));
   const btn=node('button',held?'Transaction pending':own?'Cancel listing':'Buy group');
   btn.disabled=working||held;btn.onclick=()=>orderAction([o],own);card.append(btn);grid.append(card);
  }
  for(const [key,item] of closedCards){
   if(item.asset!==selected)continue;
   const card=node('article','','listingCard closedCard');
   card.append(node('small','GROUP #'+item.order.id),node('h4',fmt(item.order.amount)+' '+asset.symbol),node('strong',item.sold?'Sold':'Closed'));
   grid.prepend(card);
  }
  el('moreOrders').hidden=list.length<=limit;updateSweep();
  renderFills(asset);
 }
 let holdings=new Map(),ownerKey='',pickerChosen=false,formKey='';
 function chooseToken(address){
  if(working||!snapshot?.assets[address])return;
  pickerChosen=true;
  if(selected!==address){selected=address;limit=24;el('sweepN').value='1';walletSeen='';status('')}
  render();balances();
 }
 el('sellToken').onchange=e=>chooseToken(e.target.value);
 function renderPicker(){
  const owner=account||authorizedAddress||'';
  if(ownerKey!==owner){ownerKey=owner;holdings.clear();pickerChosen=false}
  const assets=Object.entries(snapshot.assets),picker=el('sellToken');
  const options=assets.sort(([a],[b])=>Number((holdings.get(b)||0n)>0n)-Number((holdings.get(a)||0n)>0n)).map(([a,v])=>{
   const n=holdings.get(a);
   return new Option(v.symbol+(n===undefined?'':' · '+fmt(n)),a);
  });
  picker.replaceChildren(...options);picker.value=selected;picker.disabled=working;
  const n=holdings.get(selected),post=el('post'),key=owner+'/'+selected;
  if(key!==formKey){
   formKey=key;post.elements.groups.value='1';post.elements.price.value='';
   post.elements.qty.value=snapshot.assets[selected].unitsPerLot||'1';
   el('send').reset();post.oninput?.();
  }
  el('sellAvailable').textContent=!owner?'Connect a wallet to see available tokens.':n===undefined?'Balance unavailable':fmt(n)+' '+symbol()+' available to sell';
  const lot=Number(post.elements.qty.value);
  el('sellMax').disabled=working||!Number.isSafeInteger(lot)||lot<1||n===undefined||BigInt(lot)>n;
 }
 el('sellMax').onclick=()=>{
  const post=el('post'),qty=BigInt(post.elements.qty.value),n=holdings.get(selected);
  if(qty>0n&&n>=qty){const groups=n/qty;post.elements.groups.value=String(groups>100n?100n:groups);post.oninput()}
 };
 let balanceVersion=0,readOnlyProvider;
 async function balances(){
  const version=++balanceVersion,addr=account||authorizedAddress,token=selected,c=contract;
  const hint=el('walletReadStatus'),withdraw=el('withdraw');
  const display=(b,v)=>{el('marketBalance').textContent=b;el('marketCredit').textContent=v};
  withdraw.textContent=wrongNetwork?'Switch network to withdraw':'Withdraw proceeds';
  withdraw.disabled=!wrongNetwork;
  if(!addr){display('—','—');hint.textContent='Connect a wallet to see its balances.';return}
  if(!snapshot?.assets[token]){display('Loading…','Loading…');hint.textContent='Loading market data…';return}
  const chainHint=wrongNetwork?' · Switch to Ethereum mainnet to transact.':'';
  hint.textContent=addr+chainHint;
  try{
   let reader;
   if(c)reader=assetContract();
   else if(wrongNetwork){
    readOnlyProvider??=new ethers.JsonRpcProvider('https://ethereum-rpc.publicnode.com',1,{staticNetwork:true});
    reader=new ethers.Contract(token,abi,readOnlyProvider);
   }else{display('Loading…','Loading…');return}
   const others=Object.keys(snapshot.assets).filter(address=>address!==token);
   const [b,v,gasBalance,...rest]=await Promise.allSettled([reader.balanceOf(addr),reader.credit(addr),reader.runner.provider.getBalance(addr),...others.map(address=>new ethers.Contract(address,abi,reader.runner.provider).balanceOf(addr))]);
   if(version!==balanceVersion||c!==contract||token!==selected)return;
   if(addr!==(account||authorizedAddress))return;
   holdings=new Map();
   [token,...others].forEach((address,i)=>{const entry=[b,...rest][i];if(entry.status==='fulfilled')holdings.set(address,entry.value)});
   if(!pickerChosen&&b.status==='fulfilled'){
    const first=others.find(address=>holdings.get(address)>0n);
    pickerChosen=true;
    if(b.value===0n&&first&&!working){chooseToken(first);return}
   }
   renderPicker();
   display(b.status==='fulfilled'?fmt(b.value)+' '+symbol():'Unavailable',
    v.status==='fulfilled'?eth(v.value)+' ETH':'Unavailable');
   withdraw.disabled=!wrongNetwork && (!c||v.status!=='fulfilled'||v.value===0n);
   if(v.status==='fulfilled'&&v.value>0n&&gasBalance.status==='fulfilled'&&gasBalance.value===0n)
    hint.textContent=addr+' · This wallet has 0 ETH on Ethereum mainnet. Add ETH for withdrawal gas.'+chainHint;
   if(b.status==='rejected'||v.status==='rejected')hint.textContent=addr+' · Balance read delayed. Retrying.'+chainHint;
  }catch{if(version===balanceVersion){display('Unavailable','Unavailable');hint.textContent='Ethereum balance read failed. Retrying.'+chainHint}}
 }
 window.addEventListener('tid-wallet-change',()=>{if(location.hash==='#market'){balances();render()}});
 async function reconcile(){
  if(checking||!contract||!snapshot)return;checking=true;
  try{
   const entries=pending();
   for(const t of entries){
    const r=await contract.runner.provider.getTransactionReceipt(t.hash);
    if(!r){
     // A replacement can be confirmed while this tab is closed.
     if(!t.from||t.nonce==null||await contract.runner.provider.getTransactionCount(t.from,snapshot.block)<=t.nonce)continue;
     localStorage.setItem(storageKey,JSON.stringify(pending().filter(x=>x.hash!==t.hash)));
     status('A replacement transaction was confirmed. Review the updated listings.');render();continue;
    }
    if(r.status===1&&snapshot.block<r.blockNumber)continue;
    localStorage.setItem(storageKey,JSON.stringify(pending().filter(x=>x.hash!==t.hash)));
    status(r.status===1?'Confirmed · '+t.hash:'Transaction reverted · Refresh the listings before retrying.');render();
   }
  }finally{checking=false}
 }
 async function refreshBook(){
  if(location.hash!=='#market'||document.hidden||loading)return;loading=true;
  try{
   const res=await fetch('/market.json',{cache:'no-cache',signal:AbortSignal.timeout(8500)});
   if(!res.ok)throw Error();
   const data=await res.json(),walletKey=account||'';
   delete data.assets[hiddenSiteAsset];
   const changed=data.hash!==seen||walletKey!==walletSeen;
   if(snapshot && data.hash!==seen){
    const before=snapshot.assets[selected],after=data.assets[selected];
    if(before&&after){
     for(const o of Object.values(before.orders).filter(o=>!after.orders[o.id]).slice(-6)){
      const key=selected+'/'+o.id;
      closedCards.set(key,{asset:selected,order:o,sold:after.recent.some(f=>f.id===o.id)});
      setTimeout(()=>{closedCards.delete(key);render()},6500);
     }
    }
   }
   snapshot=data;
   if(!data.assets[selected])selected=Object.keys(data.assets)[0]||tide;
   const old=Date.now()/1000-data.timestamp>180;
   el('marketSync').textContent=(old?'Last indexed':'Ethereum')+' · Block '+number(data.block);
   if(changed){seen=data.hash;walletSeen=walletKey;render();await balances()}
   await reconcile();
  }catch{el('marketSync').textContent='Update delayed · retrying'}finally{loading=false}
 }
 async function reviewTrade(summary,purchase,preflight,send){
  const dialog=el('tradeReview');
  el('reviewTitle').textContent=purchase?'Review purchase':'Review transaction';
  el('reviewDescription').textContent=purchase?fmt(purchase.units)+' '+symbol()+' · '+purchase.ids.length+(purchase.ids.length===1?' group':' groups'):summary;
  el('reviewAmounts').hidden=!purchase;
  if(purchase){
   el('reviewTotal').textContent=eth(purchase.sum+purchase.fee)+' ETH';
   el('reviewBase').textContent=eth(purchase.sum)+' ETH';
   el('reviewFee').textContent=eth(purchase.fee)+' ETH';
   el('reviewDetails').open=false;
   el('reviewIds').textContent=purchase.ids.map(id=>'#'+id).join(', ');
  }
  const next=el('reviewProceed'),feedback=el('reviewFeedback'),back=el('reviewBack');
  next.hidden=false;next.disabled=true;back.textContent='Cancel';
  feedback.textContent='Checking this transaction on Ethereum…';
  dialog.showModal();
  let active=true,sending=false,timer;
  const dismiss=()=>{if(dialog.open)dialog.close()};
  window.addEventListener('hashchange',dismiss);
  window.addEventListener('tid-wallet-change',dismiss);
  const result=new Promise((resolve,reject)=>{
   dialog.onclose=()=>{active=false;if(!sending)resolve(null)};
   back.onclick=dismiss;
   next.onclick=async()=>{
    if(!active||sending||next.disabled)return;
    sending=true;next.disabled=true;back.textContent='Hide';
    feedback.textContent='Open your wallet to confirm the transaction.';
    try{resolve(await send())}catch(e){reject(e)}
   };

   timer=setTimeout(()=>{if(active&&next.disabled&&!sending)reject(Error('Ethereum took too long to respond. Close this review and try again.'))},20000);
   preflight().then(()=>{
    if(!active)return;
    clearTimeout(timer);next.disabled=false;feedback.textContent='Ready for wallet confirmation.';
   },e=>{if(active)reject(e)});
  });
  try{return await result}
  finally{
   clearTimeout(timer);active=false;back.disabled=false;
   next.onclick=null;dialog.oncancel=null;dialog.onclose=null;
   window.removeEventListener('hashchange',dismiss);
   window.removeEventListener('tid-wallet-change',dismiss);
  }
 }
 async function transact(prepare){
  if(working)return;working=true;render();
  let submitted=false,originalHash,originalIds=[];
  try{
   if(!contract)await connect();
   const a=assetContract(),addr=account,token=selected;
   const reg=new ethers.Contract(snapshot.assets[token].standardMining?(snapshot.assets[token].standardRegistry==='0xdd46b5667547c275fd509da89c0a27125bd58f32'?'0xdd46B5667547c275Fd509Da89C0A27125BD58f32':'0x1a48ffCc86680f535B8062B01BaE149B94444fd2'):snapshot.assets[token].paidMining?'0xCd1c084239e177CC1c821Bda5468A74E2D7EE7fD':/^[0-9]+$/.test(symbol())?'0x6f27c16cfa98C44Dc825335a60bf7B0d18977a5E':registry,['function asset(string) view returns(address)'],a.runner.provider);
   if((await reg.asset(symbol())).toLowerCase()!==token)throw Error('Registry address mismatch. Refresh the market.');
   const {summary,purchase,method,args,ids=[]}=prepare(a);
   const tx=await reviewTrade(summary,purchase,()=>method.staticCall(...args),()=>{
    if(contract?.runner!==a.runner||account!==addr||selected!==token)throw Error('Wallet or market changed. Review again.');
    return method(...args);
   });
   if(!tx){status('Review cancelled.');return}
   if(el('tradeReview').open)el('tradeReview').close();
   submitted=true;originalHash=tx.hash;originalIds=ids;
   localStorage.setItem(storageKey,JSON.stringify([...pending(),{hash:tx.hash,asset:token,ids,from:tx.from,nonce:tx.nonce}]));
   status('Submitted · '+tx.hash);render();
   const r=await tx.wait(1,90000);
   status('Confirmed in block '+number(r.blockNumber)+' · waiting for the order book');await balances();
  }catch(e){
   if(submitted && e.code==='TRANSACTION_REPLACED'){
    const latest=pending().filter(t=>t.hash!==originalHash && t.hash!==e.receipt?.hash);
    if(!e.cancelled && e.replacement)latest.push({hash:e.replacement.hash,asset:selected,ids:originalIds});
    localStorage.setItem(storageKey,JSON.stringify(latest));status(e.cancelled?'Transaction replaced or cancelled.':'Replacement confirmed.');
   }else if(submitted)status('Transaction submitted. Checking its receipt before unlocking the order.');
   else if(e.code==='CALL_EXCEPTION')status('Trade unavailable. The order may have filled, or the wallet balance may be too low. Refresh and review again.');
   else status(e.shortMessage||e.message||'RPC unavailable. Retry after checking your wallet.');
   if(el('tradeReview').open){
    const message=e.code==='ACTION_REJECTED'||e.code===4001?'Wallet request declined.':el('marketStatus').textContent;
    el('reviewFeedback').textContent=message;el('reviewProceed').hidden=true;
    el('reviewBack').textContent='Close';el('reviewBack').onclick=()=>el('tradeReview').close();
   }
  }finally{working=false;render();refreshBook()}
 }
 function quote(){
  const f=new FormData(el('post')),g=BigInt(f.get('groups')),n=BigInt(f.get('qty')),v=ethers.parseEther(f.get('price'));
  if(g<1n||g>100n||n<1n||v<1n||n>=2n**128n||v>=2n**128n)throw Error('Check group quantity and price.');
  const available=holdings.get(selected);
  if(available!==undefined&&g*n>available)throw Error('Listing exceeds your available '+symbol()+' balance.');
  return {g,n,v};
 }
 function orderAction(rows,cancel=false){
  const token=selected;
  transact(a=>{
   if(token!==selected||rows.some(o=>lockSet().has(o.id)))throw Error('Order already pending.');
   if(cancel)return {summary:'Cancel group #'+rows[0].id+'?',method:a.cancelSale,args:[rows[0].id],ids:[rows[0].id]};
   if(rows.some(o=>o.seller===account.toLowerCase()))throw Error('Your own groups cannot be included.');
   const ids=rows.map(o=>o.id),sum=rows.reduce((v,o)=>v+BigInt(o.wei),0n),fee=rows.reduce((v,o)=>v+BigInt(o.wei)/50n,0n);
   const units=rows.reduce((v,o)=>v+BigInt(o.amount),0n);
   return {purchase:{units,sum,fee,ids},method:a.sweep,args:[ids,{value:sum+fee}],ids};
  });
 }
 el('sweepBtn').onclick=async()=>{
  if(working)return;
  if(!contract){try{await connect()}catch(e){status(e.shortMessage||e.message);return}}
  if(!contract||!account){status('Connect an Ethereum mainnet wallet to buy.');return}
  const rows=updateSweep();
  if(!rows.length){status('No eligible groups available.');return}
  orderAction(rows);
 };
 el('post').oninput=()=>{if(snapshot?.assets[selected])renderPicker();try{const q=quote();el('postSum').textContent=q.g+' groups · '+fmt(q.g*q.n)+' '+symbol()+' · seller receives '+eth(q.g*(q.v-q.v/50n))+' ETH'}catch(e){el('postSum').textContent=e.message.startsWith('Listing exceeds')?e.message:'Set a price per group to see your proceeds.'}};
 el('post').onsubmit=e=>{e.preventDefault();transact(a=>{const {g,n,v}=quote();return {summary:'List '+g+' groups of '+fmt(n)+' '+symbol()+' at '+eth(v)+' ETH each. Net per sale: '+eth(v-v/50n)+' ETH.',method:a.postGroups,args:[n,v,g]}})};
 el('send').onsubmit=e=>{e.preventDefault();transact(a=>{const f=new FormData(e.target),to=ethers.getAddress(f.get('to')),qty=BigInt(f.get('qty'));if(qty<=0n||to===ethers.ZeroAddress)throw Error('Invalid recipient or amount.');return {summary:'Send '+fmt(qty)+' '+symbol()+' to '+to,method:a.transfer,args:[to,qty]}})};
 el('withdraw').onclick=async()=>{
  if(wrongNetwork){
   try{await connect();await balances();status('Review the mainnet balance before withdrawing.')}
   catch(e){status(e.code===4001?'Network switch declined. Select Ethereum mainnet in your wallet and retry.':e.shortMessage||e.message)}
   return;
  }
  let gasBalance;
  try{if(contract)gasBalance=await contract.runner.provider.getBalance(account)}catch{status('Could not check gas balance. Please retry.');return}
  if(gasBalance===0n){
   status('Add ETH to this wallet on Ethereum mainnet to pay gas, then withdraw.');return;
  }
  return transact(a=>({summary:'Withdraw '+symbol()+' market proceeds to '+account,method:a.withdraw,args:[]}));
 };
 el('moreOrders').onclick=()=>{limit+=24;render()};
 window.addEventListener('storage',e=>{if(e.key===storageKey)render()});
 window.addEventListener('hashchange',refreshBook);document.addEventListener('visibilitychange',refreshBook);
 async function poll(){await refreshBook();setTimeout(poll,12000+Math.random()*2500)}poll();
})();
