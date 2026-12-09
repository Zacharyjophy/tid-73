const hiddenSiteAsset='0xcf711863ef197900c38f0acd12404d45f40d21bf';
const holderSearch=document.querySelector('#findHolder');
let publicState,holderPage=0,showSenders=false;
const number=n=>Number(n).toLocaleString('en-US');
function localTimestamp(seconds){
 const date=new Date(seconds*1000),pad=value=>String(value).padStart(2,'0');
 const offset=-date.getTimezoneOffset(),minutes=Math.abs(offset);
 return {
  date:[date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-'),
  time:[date.getHours(),date.getMinutes(),date.getSeconds()].map(pad).join(':'),
  zone:'UTC'+(offset>=0?'+':'-')+pad(Math.floor(minutes/60))+':'+pad(minutes%60),
  iso:date.toISOString()
 };
}
function explorer(kind,value,text){
 const a=document.createElement('a');a.href='https://etherscan.io/'+kind+'/'+value;a.textContent=text;a.target='_blank';a.rel='noopener';return a;
}
function holders(){
 if(!publicState)return;
 const source=showSenders?(publicState.claimSenders||[]):publicState.holders;
 document.querySelector('#ledgerCaption').textContent=showSenders?'Distinct transaction senders and their confirmed claims. Lot ownership can change after a claim.':'Positive TIDE balances at the indexed block.';
 const rows=source.map(([address,amount],i)=>[address,amount,i+1]).filter(([a])=>a.includes(holderSearch.value.trim().toLowerCase()));
 const pages=Math.max(1,Math.ceil(rows.length/20));holderPage=Math.min(holderPage,pages-1);
 const list=document.querySelector('#holderPage');list.replaceChildren();
 if(!rows.length)list.textContent=source.length?'No matching addresses.':showSenders?'No confirmed claims yet.':'No redeemed TIDE balances at this block.';
 for(const [address,amount,rank] of rows.slice(holderPage*20,holderPage*20+20)){
  const row=document.createElement('div');row.className='ledger';row.append(explorer('address',address,'#'+rank+' · '+address),number(amount)+(showSenders?' claims':' TIDE'));list.append(row);
 }
 document.querySelector('#pageNumber').textContent=(holderPage+1)+' / '+pages;
 document.querySelector('#prevPage').disabled=holderPage===0;document.querySelector('#nextPage').disabled=holderPage+1>=pages;
}
function setLedgerMode(mode){
 showSenders=mode;holderPage=0;
 document.querySelector('#viewHolders').setAttribute('aria-pressed',String(!mode));
 document.querySelector('#viewMiners').setAttribute('aria-pressed',String(mode));holders();
}
document.querySelector('#viewHolders').onclick=()=>{location.hash='holders'};
document.querySelector('#viewMiners').onclick=()=>{location.hash='miners'};
holderSearch.oninput=()=>{holderPage=0;holders()};
document.querySelector('#prevPage').onclick=()=>{holderPage--;holders()};
document.querySelector('#nextPage').onclick=()=>{holderPage++;holders()};
function renderPublic(data){
 const previous=publicState;publicState=data;
 document.documentElement.dataset.chainStatus=Date.now()/1000-data.timestamp<=180?'live':'delayed';
 const clock=localTimestamp(data.timestamp);
 document.querySelector('#sync').textContent=(Date.now()/1000-data.timestamp>180?'Last indexed':'Ethereum')+' · Block '+number(data.block)+' · '+clock.time+' '+clock.zone;
 if(previous?.block===data.block)return;
 document.querySelector('#claims').textContent=number(data.claims);
 document.querySelector('#holdersCount').textContent=number(data.holders.length);
 renderMeter('#miningMeter',data.unlocked);
 const claimedUnits=Number(data.claims)*1000;
 const mintedUnits=Number(data.minted);
 renderMeter('#tokenMeter',claimedUnits);
 const issuance=document.querySelector('#tokenMeter');
 const track=issuance.querySelector('.meterTrack');
 const pendingUnits=claimedUnits-mintedUnits;
 issuance.querySelector('.mintedFill').style.transform='scaleX('+mintedUnits/Number(track.getAttribute('aria-valuemax'))+')';
 issuance.querySelector('#issuedMinted').textContent=number(mintedUnits)+' TIDE';
 issuance.querySelector('#issuedPending').textContent=number(pendingUnits)+' TIDE';
 track.setAttribute('aria-valuetext',number(mintedUnits)+' TIDE minted to wallets, '+number(pendingUnits)+' TIDE awaiting redemption');
 document.querySelector('#minerWallets').textContent=data.claimSenders?number(data.claimSenders.length):'—';
 const list=document.querySelector('#recent');list.replaceChildren();
 for(const item of data.recent){const r=document.createElement('div');r.className='ledger';r.append('Lot #'+number(item.slot),explorer('tx',item.tx,'Block '+number(item.block)+' ↗'));list.append(r)}
 if(!data.recent.length)list.textContent='Awaiting the first confirmed claim.';
 holders();countdown();
}
function renderMeter(selector,value){
 const meter=document.querySelector(selector),track=meter.querySelector('.meterTrack');
 const fraction=value/Number(track.getAttribute('aria-valuemax'));
 meter.querySelector('.meterValue strong').textContent=number(value);
 meter.querySelector('.meterPercent').textContent=(fraction*100).toFixed(2)+'%';
 track.setAttribute('aria-valuenow',String(value));
 track.firstElementChild.style.transform='scaleX('+fraction+')';
}
function countdown(){
 if(!publicState)return;
 const {start,unlocked,claims}=publicState,remain=Math.max(0,start+unlocked/128*900-Math.floor(Date.now()/1000));
 document.querySelector('#nextTide').textContent=number(unlocked-claims)+' available · '+(unlocked===9344?'All tides unlocked':remain?'+128 in '+Math.floor(remain/60)+'m '+String(remain%60).padStart(2,'0')+'s':'Awaiting next indexed block');
}
setInterval(countdown,1000);

let lookupVersion=0;
async function lookupAddress(){
 const version=++lookupVersion;
 const address=holderSearch.value.trim(),result=document.querySelector('#lookupResult');
 result.textContent='';
 if(!/^0x[0-9a-f]{40}$/i.test(address))return;
 result.textContent='Reading balance…';
 try{
  const response=await fetch('/api/balance/'+address.toLowerCase(),{cache:'no-store'});
  if(!response.ok)throw Error();
  const data=await response.json();
  const miners=publicState?.claimSenders||[],rank=miners.findIndex(([a])=>a===address.toLowerCase());
  if(version===lookupVersion)result.textContent=(rank>=0?'Mining rank #'+(rank+1)+' · '+number(miners[rank][1])+' claims · ':'')+BigInt(data.balance).toLocaleString('en-US')+' TIDE · Block '+number(data.block);
 }catch{if(version===lookupVersion)result.textContent='Balance lookup unavailable. Try again.'}
}
holderSearch.addEventListener('input',lookupAddress);
const planner=document.querySelector('#assetPlan');
function fixedClaimFee(mode){return mode.startsWith('batch')?'0.00073':'0'}
function paidPoolDetails(){
 return document.querySelector('#paidPoolDetails').content.cloneNode(true);
}
const paidPoolTerms=document.querySelector('#paidPoolTerms');
paidPoolTerms.append(paidPoolDetails());
function updateLaunchMode(){
 const mode=planner.elements.mode.value,live=mode!=='draft',paid=mode.startsWith('batch');
 paidPoolTerms.hidden=!paid;
 document.querySelector('#fixedClaimFee').hidden=!live;
 document.querySelector('#fixedClaimValue').textContent=fixedClaimFee(mode)+' ETH';
 document.querySelector('#launchPayment').textContent=paid?'0.01 ETH':live?'7.3 ETH':'Draft only';
 document.querySelector('#selectedSchedule').textContent=live?'128 lots / '+(mode==='batch5'?5:15)+' min':'Custom draft';
 document.querySelector('#customPlan').hidden=live;document.querySelector('#customPlan').disabled=live;
 document.querySelector('#modeDetails').textContent=paid?'0.00073 ETH per claim · 80% asset liquidity at sellout · 18% TIDE liquidity every 128 claims · 2% shared gas reserve':live?'Issuer funds 7.3 ETH. Claims cost network gas only. 1.314 ETH (18%) adds TIDE liquidity at issuance. 5.84 ETH (80%) funds asset liquidity at sellout. 0.146 ETH (2%) funds the gas reserve.':'Preview a custom schedule without publishing an asset.';
 document.querySelector('#planResult').textContent='Preview your updated schedule.';
}
planner.addEventListener('change',e=>{if(e.target.name==='mode')updateLaunchMode()});
updateLaunchMode();
const issueButton=document.querySelector('#issueAsset');
const issueStatus=document.querySelector('#issueStatus');
let reviewed=null;
document.addEventListener('input',e=>{if(e.target.form!==planner)return;reviewed=null;issueButton.hidden=true;document.querySelector('#planResult').textContent='Review your updated terms.';});
planner.onsubmit=e=>{
 reviewed=null;issueButton.hidden=true;
 e.preventDefault();
 const fields=new FormData(e.target),out=document.querySelector('#planResult');
 try{
  const ticker=fields.get('ticker'),units=BigInt(fields.get('units')),price=ethers.parseEther(fields.get('mode')==='draft'?fields.get('draftPrice'):fixedClaimFee(fields.get('mode')));
  if(units<1n||units>=2n**64n||price<0n||price>=2n**128n)throw Error('Value outside the registry limits.');
  const draft=fields.get('mode')==='draft',cap=draft?BigInt(fields.get('cap')):9344n,batch=draft?BigInt(fields.get('batch')):128n,minutes=draft?BigInt(fields.get('minutes')):fields.get('mode')==='batch5'?5n:15n;
  if(batch>cap){out.textContent='Lots per unlock must fit within total lots.';return}
  out.textContent=(draft?'Design only · ':'')+(cap*units).toLocaleString('en-US')+' '+ticker+' maximum · '+units.toLocaleString('en-US')+' per lot · '+ethers.formatEther(price)+' ETH per claim · final unlock '+(((cap-1n)/batch)*minutes).toLocaleString('en-US')+' minutes after launch.';
  if(!draft){
   const paid=fields.get('mode').startsWith('batch');
   reviewed={ticker,units,price,paid,interval:Number(minutes)*60};
   issueButton.textContent=paid?'Issue for 0.01 ETH':'Launch with 7.3 ETH';
   if(!paid)out.textContent+=' You pay 7.3 ETH plus network gas. 1.314 ETH adds permanent TIDE liquidity at issuance. 5.84 ETH stays locked until all 9,344 lots are claimed. 0.146 ETH is the official share. LP positions cannot be withdrawn.';
   if(paid)out.textContent+=' Successful claims are nonrefundable. 80% funds the asset pool at sellout, 18% funds TIDE liquidity every 128 claims, and 2% funds the shared gas reserve. The issuer and protocol team cannot remove liquidity or transfer LP positions. The treasury can withdraw the unused gas reserve.';

   issueButton.hidden=false;
  }
 }catch(e){out.textContent='Check the lot reward and ETH price.'}
};

issueButton.onclick=async()=>{
 const terms=reviewed;
 if(!terms||issueButton.disabled)return;
 issueButton.disabled=true;
 let submitted;
 try{
  if(!contract)await connect(true);
  if(!contract)throw Error('Connect an Ethereum mainnet wallet to issue.');
  const signer=contract.runner;
  if((await signer.provider.getNetwork()).chainId!==1n)throw Error('Switch to Ethereum mainnet.');
  const registry=new ethers.Contract(terms.paid?'0xCd1c084239e177CC1c821Bda5468A74E2D7EE7fD':'0xdd46B5667547c275Fd509Da89C0A27125BD58f32',[
   'function tideLiquidityETH() view returns(uint256)','function liquidityETH() view returns(uint256)','function asset(string) view returns(address)','function launchFee() view returns(uint256)',
   'function issue(string,uint64,uint16) payable returns(address)','function treasury() view returns(address)','function issuePaid(string,uint64,uint128) payable returns(address)',
   'event Issued(string ticker,address indexed token,address indexed issuer,uint64 unitsPerLot)'
  ],signer);
  if(!terms.paid){
   const split=await Promise.all([registry.tideLiquidityETH(),registry.liquidityETH()]).catch(()=>[]);
   if(split[0]!==ethers.parseEther('1.314')||split[1]!==ethers.parseEther('5.84'))throw Error('The 80/18/2 standard registry is not active yet.');
  }
  const [fee,fund,existing]=await Promise.all([registry.launchFee(),registry.treasury(),registry.asset(terms.ticker)]);
  if(fee!==ethers.parseEther(terms.paid?'0.01':'7.3')||fund.toLowerCase()!=='0x4f0495c1424798f4697c332a766a2ae91659498a')throw Error('Launch terms could not be verified.');
  if(existing!==ethers.ZeroAddress)throw Error('This ticker is already registered.');
  const method=registry.issue;
  const args=[terms.ticker,terms.units,terms.interval,{value:fee}];
  await method.estimateGas(...args);
  if(reviewed!==terms)throw Error('Review the updated terms.');
  issueStatus.textContent='Confirm issuance in your wallet.';
  const tx=await method(...args);
  submitted=tx.hash;
  issueStatus.replaceChildren('Submitted · ',explorer('tx',submitted,'View transaction'));
  const receipt=await tx.wait();
  const event=receipt.logs.filter(l=>l.address.toLowerCase()===registry.target.toLowerCase()).map(l=>registry.interface.parseLog(l)).find(l=>l?.name==='Issued'&&l.args.ticker===terms.ticker);
  if(!event)throw Error('Check the issuance receipt.');
  issueStatus.replaceChildren(terms.ticker+' issued · ',explorer('address',event.args.token,event.args.token));
  reviewed=null;issueButton.hidden=true;
 }catch(error){
  issueStatus.textContent=error.shortMessage||error.message;
  if(submitted)issueStatus.append(' · ',explorer('tx',submitted,'View transaction'));
 }finally{issueButton.disabled=false}
};
const portfolio=document.querySelector('#portfolio');
const rows=document.querySelector('#walletRows');
const more=document.querySelector('#moreTokens');
let portfolioRun=0,nextTokens=null,knownTokens;
const commonTokens=[
 ['USDC','0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',6],
 ['USDT','0xdac17f958d2ee523a2206206994597c13d831ec7',6],
 ['WETH','0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',18],
 ['DAI','0x6b175474e89094c44da98b954eedeac495271d0f',18]
];
function assetRow(symbol,value,address){
 const row=document.createElement('div'),amount=document.createElement('span');
 row.className='ledger';amount.textContent=value;
 row.append(address?explorer('token',address,symbol):symbol,amount);rows.append(row);
}
function units(value,decimals){
 const [whole,fraction]=ethers.formatUnits(value,decimals).split('.');
 return BigInt(whole).toLocaleString('en-US')+(fraction&&fraction!=='0'?'.'+fraction:'');
}
async function discoverTokens(run){
 more.disabled=true;
 const params=new URLSearchParams({...nextTokens,type:'ERC-20'});
 try{
  const res=await fetch('https://eth.blockscout.com/api/v2/addresses/'+account+'/tokens?'+params,{signal:AbortSignal.timeout(8000),referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error();
  const page=await res.json();
  if(run!==portfolioRun)return;
  for(const item of page.items){
   const token=item.token,addr=(token.address_hash||token.address||'').toLowerCase();
   if(addr===hiddenSiteAsset||!ethers.isAddress(addr)||knownTokens.has(addr)||!token.symbol||token.decimals==null||BigInt(item.value)<=0n)continue;
   assetRow(token.symbol,units(item.value,Number(token.decimals)),addr);knownTokens.add(addr);
  }
  nextTokens=page.next_page_params;more.hidden=!nextTokens;
  document.querySelector('#discovery').textContent='Additional ERC-20 balances indexed by Blockscout.';
 }catch{if(run===portfolioRun){document.querySelector('#discovery').textContent='Token index unavailable. Check any ERC-20 by contract below.';more.hidden=false;more.textContent='Retry token index'}}
 finally{if(run===portfolioRun)more.disabled=false}
}
async function openPortfolio(){
 const run=++portfolioRun,owner=account,provider=contract.runner.provider;
 knownTokens=new Set([contract.target.toLowerCase()]);nextTokens=null;
 rows.replaceChildren();more.hidden=true;more.textContent='Load more tokens';
 document.querySelector('#portfolioAddress').textContent=owner;
 document.querySelector('#discovery').textContent='Checking wallet balances…';
 document.querySelector('#tokenResult').textContent='';document.querySelector('#tokenLookup').reset();
 assetRow('TIDE',document.querySelector('#balance').textContent,contract.target);
 portfolio.showModal();
 await Promise.allSettled([
  provider.getBalance(owner).then(value=>{if(run===portfolioRun)assetRow('ETH',units(value,18))}).catch(()=>{if(run===portfolioRun)assetRow('ETH','Unavailable')}),
  ...commonTokens.map(async ([symbol,address,decimals])=>{
   const token=new ethers.Contract(address,['function balanceOf(address) view returns(uint256)'],provider);
   const value=await token.balanceOf(owner);
   if(run===portfolioRun&&value>0n&&!knownTokens.has(address)){knownTokens.add(address);assetRow(symbol,units(value,decimals),address)}
  }),discoverTokens(run)
 ]);
}
more.onclick=()=>discoverTokens(portfolioRun);
document.querySelector('#closeWallet').onclick=()=>portfolio.close();
portfolio.onclose=()=>{portfolioRun++};
document.querySelector('#walletHistory').onclick=()=>{portfolio.close();holderSearch.value=account;holderSearch.dispatchEvent(new Event('input'))};
let lookupTokenVersion=0;
document.querySelector('#tokenLookup').onsubmit=async e=>{
 e.preventDefault();const run=portfolioRun,id=++lookupTokenVersion,out=document.querySelector('#tokenResult');
 try{
  const address=ethers.getAddress(new FormData(e.target).get('token').trim());
  if(address.toLowerCase()===hiddenSiteAsset){out.textContent='This asset is not listed.';return}
  out.textContent='Reading contract…';
  const token=new ethers.Contract(address,['function balanceOf(address) view returns(uint256)','function symbol() view returns(string)','function decimals() view returns(uint8)'],contract.runner.provider);
  const [value,symbol,decimals]=await Promise.all([token.balanceOf(account),token.symbol(),token.decimals()]);
  if(run===portfolioRun&&id===lookupTokenVersion)out.textContent=units(value,decimals)+' '+symbol;
 }catch{if(run===portfolioRun&&id===lookupTokenVersion)out.textContent='Could not read this ERC-20 contract on Ethereum mainnet.'}
};

const assetDirectory=document.querySelector('#launchAssets');
const directoryState=document.querySelector('#directoryState');
const copyStatus=document.querySelector('#copyStatus');
let directoryBusy=false,directoryKey;
async function copyAssetValue(button,value){
 try{
  await navigator.clipboard.writeText(value);
  copyStatus.textContent=button.dataset.kind+' copied.';
 }catch{
  const manual=document.createElement('input');
  manual.readOnly=true;manual.value=value;manual.setAttribute('aria-label','Text to copy');
  copyStatus.replaceChildren('Select and copy manually: ',manual);manual.select();
 }
}
function assetCard(address,asset){
 const card=document.createElement('article'),head=document.createElement('div');
 const title=document.createElement('h4');title.textContent=asset.symbol;
 const link=explorer('address',address,address.slice(0,8)+'…'+address.slice(-6)+' ↗');link.title=address;
 const badge=document.createElement('span');badge.className='mintFeeBadge';
 if(typeof asset.mintPriceWei==='string' && /^\d+$/.test(asset.mintPriceWei)){
  const fee=BigInt(asset.mintPriceWei);
  badge.dataset.fee=fee===0n?'free':'paid';
  badge.textContent=fee===0n?'Free mint':'Paid mint · '+ethers.formatEther(fee)+' ETH';
  badge.title='Per claim. Network gas is additional.';
 }else{badge.textContent='Mint fee pending'}
 const identity=document.createElement('div');identity.className='mintIdentity';identity.append(title,badge);
 head.append(identity,link);card.append(head);
 const progress=document.createElement('div');
 progress.className='miniMining';
 progress.innerHTML='<div class="miniHead"><span>Mining progress</span><strong></strong></div><div class="miniRail" aria-hidden="true"><i></i><i></i></div><div class="miniLegend"><span></span><span></span></div><small></small>';
 const slots=document.createElement('div');
 slots.className='miniMining miniSlots';
 slots.innerHTML='<div class="miniHead"><span>Slots open</span><strong>—</strong></div><div class="miniRail" aria-hidden="true"><i></i></div><small class="unlockClock"></small>';
 card.append(slots,progress);
 const command='npm run mainnet -- mine '+(asset.standardMining?'--standard-asset ':asset.paidMining?'--paid-asset ':'--asset ')+asset.symbol;
 const code=document.createElement('code');code.textContent=command;card.append(code);
 const actions=document.createElement('div');actions.className='assetCopyActions';
 for(const [label,kind,value] of [['Copy contract','Contract address',address],['Copy mining command','Mining command',command]]){
  const button=document.createElement('button');button.type='button';button.textContent=label;button.dataset.kind=kind;
  button.setAttribute('aria-label',label+' for '+asset.symbol);button.onclick=()=>copyAssetValue(button,value);actions.append(button);
 }
 card.append(actions);if(asset.paidMining)card.append(paidPoolDetails());return card;
}
function updateMiningCard(card,asset,timestamp){
 const box=card.querySelector('.miniMining:not(.miniSlots)'),status=box.querySelector('strong');
 if(!Number.isInteger(asset.claims)||!Number.isInteger(asset.redeemedLots)||!asset.unitsPerLot||!asset.start){
  status.textContent='Awaiting index';return;
 }
 const interval=asset.interval||900,cap=9344,unlocked=Math.min(cap,128*(1+Math.floor((timestamp-asset.start)/interval)));
 const slots=card.querySelector('.miniSlots');
 slots.querySelector('strong').textContent=number(unlocked)+' / '+number(cap)+' · '+(100*unlocked/cap).toFixed(1)+'%';
 slots.querySelector('i').style.transform='scaleX('+unlocked/cap+')';
 const clock=slots.querySelector('.unlockClock');
 if(unlocked===cap){
  delete clock.dataset.nextUnlock;
  clock.textContent='All slots unlocked';
 }else{
  clock.dataset.nextUnlock=String(Number(asset.start)+(unlocked/128)*interval);
  updateUnlockClock(clock,Math.floor(Date.now()/1000));
 }
 const claimed=asset.claims,redeemed=asset.redeemedLots,available=unlocked-claimed;
 status.textContent=claimed===cap?'Mining complete':available>0?'Open for mining':'Awaiting next unlock';
 const rail=box.querySelectorAll('i');
 rail[0].style.transform='scaleX('+claimed/cap+')';
 rail[1].style.transform='scaleX('+redeemed/cap+')';
 const labels=box.querySelectorAll('.miniLegend span'),units=BigInt(asset.unitsPerLot);
 labels[0].textContent=(BigInt(redeemed)*units).toLocaleString('en-US')+' minted';
 labels[1].textContent=(BigInt(claimed-redeemed)*units).toLocaleString('en-US')+' pending redemption';
 box.querySelector('small').textContent=number(claimed)+' / '+number(cap)+' lots claimed · '+number(available)+' available';
}
function updateUnlockClock(clock,now){
 const remaining=Number(clock.dataset.nextUnlock)-now;
 clock.textContent=remaining>0?'Next 128 slots in '+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0'):'Awaiting indexed block';
}
setInterval(()=>{
 if(location.hash!=='#launchpad'||document.hidden)return;
 const now=Math.floor(Date.now()/1000);
 for(const clock of assetDirectory.querySelectorAll('[data-next-unlock]'))updateUnlockClock(clock,now);
},1000);
async function syncAssetDirectory(){
 if(location.hash!=='#launchpad'||document.hidden||directoryBusy)return;
 directoryBusy=true;
 try{
  const res=await fetch('/market.json',{cache:'no-cache',signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error();
  const data=await res.json(),entries=Object.entries(data.assets).filter(([addr])=>addr.toLowerCase()!==hiddenSiteAsset).reverse();
  if(entries.some(([address,asset])=>!ethers.isAddress(address)||!/^(?:[A-Z]{3,8}|[0-9]{2,8})$/.test(asset.symbol)))throw Error();
  const key=JSON.stringify(entries.map(([address,asset])=>[address,asset.symbol,asset.mintPriceWei]));
  if(directoryKey!==key){assetDirectory.replaceChildren(...entries.map(([address,asset])=>assetCard(address,asset)));directoryKey=key}
  entries.forEach(([,asset],i)=>updateMiningCard(assetDirectory.children[i],asset,data.timestamp));
  directoryState.textContent=entries.length+' registered '+(entries.length===1?'asset':'assets')+' · Block '+number(data.block);
 }catch{directoryState.textContent=directoryKey?'Showing the last received asset list. Retrying…':'Asset list unavailable. Retrying…'}
 finally{directoryBusy=false}
}
window.addEventListener('hashchange',syncAssetDirectory);
document.addEventListener('visibilitychange',syncAssetDirectory);
setInterval(syncAssetDirectory,15000);syncAssetDirectory();
