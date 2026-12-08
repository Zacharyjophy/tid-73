import fs from 'node:fs';
import path from 'node:path';
import {ZeroHash} from 'ethers';

// A proof file is a hint. The current owner and challenge decide what may be sent.
export async function recoverSaved({dir,unlocked,asset,deriveKey,send,redeem,claimPrice=0n}) {
    const files=fs.readdirSync(dir).filter(name=>/^(0|[1-9][0-9]*)\.json$/.test(name));
    for(const file of files){
        const slot=Number(file.slice(0,-5));
        if(slot>=unlocked)continue;
        const owner=await asset.owner(slot);
        if(BigInt(owner)===1n)continue;
        const key=deriveKey(slot);
        if(owner===key.root){
            await redeem(slot,key);
            continue;
        }
        if(owner!==ZeroHash)continue;
        let proof;
        try{proof=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'))}
        catch{console.warn('Unreadable saved proof for slot',slot);continue}
        if(proof?.root!==key.root || !Array.isArray(proof.nonces) || proof.nonces.length!==4 ||
            !proof.nonces.every(n=>typeof n==='string' && /^\d{1,20}$/.test(n) && BigInt(n)<2n**64n)){
            console.warn('Incomplete or mismatched saved proof for slot',slot);
            continue;
        }
        const challenge=await asset.challenge(slot,key.root);
        if(proof.challenge!==challenge.slice(2)){console.warn('Stale proof for slot',slot);continue}
        try{await asset.claim.staticCall(slot,key.root,proof.nonces,{value:claimPrice})}
        catch(error){
            if(error.code!=='CALL_EXCEPTION')throw error;
            console.warn('Saved proof rejected for slot',slot);
            continue;
        }
        console.log('Recovering saved claim for slot',slot);
        await send(asset.claim,[slot,key.root,proof.nonces],claimPrice);
        if(await asset.owner(slot)!==key.root)throw Error('Could not confirm recovered claim for slot '+slot);
        await redeem(slot,key);
    }
}

// Found events carry the original commitment even if the local proof file was lost.
export async function recoverOnChain({asset,first,last,deriveKey,redeem}){
    for(let from=first;from<=last;from+=2000){
        const events=await asset.queryFilter(asset.filters.Found(),from,Math.min(from+1999,last));
        for(const event of events){
            const slot=Number(event.args.slot);
            const key=deriveKey(slot);
            if(key.root===event.args.root && await asset.owner(slot)===key.root)await redeem(slot,key);
        }
    }
}
