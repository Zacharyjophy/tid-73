const times=[];let next=0;const start=performance.now();
await Promise.all(Array.from({length:100},async()=>{while(next++<10000){const t=performance.now(),r=await fetch('http://127.0.0.1:18731/state');if(!r.ok||!(await r.json()).block)throw Error('state');times.push(performance.now()-t)}}));
times.sort((a,b)=>a-b);console.log(JSON.stringify({requests:times.length,concurrency:100,requestsPerSecond:Math.round(10000e3/(performance.now()-start)),p95ms:times[9499]}));
