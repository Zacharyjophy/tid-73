import os
import sys
import argparse, concurrent.futures, hashlib, json, secrets, time
from pathlib import Path
import numpy as np
import pyopencl as cl

def gpu_report(device):
    report = dict(name=device.name.strip(), vendor=device.vendor.strip(),
                  driver=device.driver_version, opencl=device.version, compatible=False)
    try:
        ctx = cl.Context([device])
        queue = cl.CommandQueue(ctx)
        kernel = cl.Program(ctx, Path(__file__).with_name("leaf.cl").read_text()).build().search
        seed = bytes(range(32))
        base = (1 << 42) + 17
        def message(nonce):
            return seed[:8] + nonce.to_bytes(8, "big") + (16384).to_bytes(4, "big") + bytes.fromhex("8282") + seed
        padded = message(0) + bytes.fromhex("800000000000000001b0")
        words = np.frombuffer(padded, dtype=">u4").astype(np.uint32)
        src = cl.Buffer(ctx, cl.mem_flags.READ_ONLY | cl.mem_flags.COPY_HOST_PTR, hostbuf=words)
        result = cl.Buffer(ctx, cl.mem_flags.READ_WRITE, 4)
        prefixes = [int.from_bytes(hashlib.sha256(message(base+i)).digest()[:8], "big") for i in range(256)]
        minimum = min(prefixes)
        for limit, expected in [(minimum, 0xffffffff), (minimum+1, prefixes.index(minimum))]:
            answer = np.array([0xffffffff], dtype=np.uint32)
            cl.enqueue_copy(queue, result, answer)
            kernel(queue, (256,), None, src, np.uint64(base), np.uint64(limit), result)
            cl.enqueue_copy(queue, answer, result).wait()
            if int(answer[0]) != expected:
                raise ValueError("GPU result differs from the SHA-256 reference")
        report["compatible"] = True
    except (cl.Error, RuntimeError, ValueError) as error:
        report["error"] = str(error)
    return report

def run(d,jobs,seconds,batch,lane,lanes):
    ctx=cl.Context([d]); q=cl.CommandQueue(ctx)
    kernel=cl.Program(ctx,Path(__file__).with_name("leaf.cl").read_text()).build().search
    stop_path=Path(os.environ["TID_STOP_FILE"]) if os.environ.get("TID_STOP_FILE") else None
    results=[]
    for slot,seed,work in jobs:
        c=bytes.fromhex(seed)
        if len(c)!=32 or not 1<work<2**56 or not 0<=slot<9344:raise ValueError("invalid job")
        nonces=[]
        for stage in range(1 if seconds else 4):
            msg=c[:8]+bytes(8)+(16384+slot).to_bytes(4,"big")+bytes.fromhex("8282")+c
            words=np.frombuffer(msg+bytes.fromhex("800000000000000001b0"),dtype=">u4").astype(np.uint32)
            buf=cl.Buffer(ctx,cl.mem_flags.READ_ONLY|cl.mem_flags.COPY_HOST_PTR,hostbuf=words)
            out=cl.Buffer(ctx,cl.mem_flags.READ_WRITE,4); answer=np.zeros(1,dtype=np.uint32)
            start=time.perf_counter(); scanned=0; base=(lane*(1<<64))//lanes + secrets.randbits(32)
            while True:
                if stop_path and stop_path.exists(): raise InterruptedError("Stopped by operator")
                if base+scanned+batch>((lane+1)*(1<<64))//lanes:raise RuntimeError("lane exhausted")
                cl.enqueue_fill_buffer(q,out,np.uint32(0xffffffff),0,4)
                kernel(q,(batch,),None,buf,np.uint64(base+scanned),np.uint64((1<<64)//work),out)
                cl.enqueue_copy(q,answer,out).wait()
                nonce=base+scanned+int(answer[0]); scanned+=batch; elapsed=time.perf_counter()-start
                if seconds and elapsed>=seconds:
                    results.append(dict(device=d.name,mhash_s=scanned/elapsed/1e6,seconds=elapsed));break
                if not seconds and int(answer[0])<batch:
                    leaf=hashlib.sha256(msg[:8]+nonce.to_bytes(8,"big")+msg[16:]).digest()
                    assert int.from_bytes(leaf[:8],"big")<(1<<64)//work
                    nonces.append(str(nonce))
                    c=leaf
                    break
        if not seconds:
            results.append(dict(slot=slot,nonces=nonces,leaf=c.hex(),device=d.name))
    return results

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("mode",choices=["devices","check","bench","mine"]);p.add_argument("--jobs");p.add_argument("--seconds",type=int,default=15);p.add_argument("--batch",type=int,default=1<<23);p.add_argument("--lane",type=int,default=0);p.add_argument("--lanes",type=int,default=1);a=p.parse_args()
    if not 0<=a.lane<a.lanes<=65536:raise SystemExit("invalid lane")
    ds=[d for plat in cl.get_platforms() for d in plat.get_devices() if d.available and d.type & cl.device_type.GPU]
    reports = [gpu_report(d) for d in ds]
    ds = [d for d, report in zip(ds, reports) if report["compatible"]]
    if a.mode == "check":
        print(json.dumps(reports, indent=2))
        raise SystemExit(0 if ds and all(r["compatible"] for r in reports) else 1)
    if not ds:raise SystemExit("No compatible OpenCL GPU. Run miner.py check for diagnostics.")
    if a.mode=="devices":print(json.dumps([d.name for d in ds]));quit()
    if not 1<=a.seconds<=3600 or not 1024<=a.batch<=1<<25:raise SystemExit("invalid arguments")
    jobs=json.loads(sys.stdin.read() if a.jobs=="-" else Path(a.jobs).read_text(encoding="utf-8-sig")) if a.mode=="mine" else [[0,"00"*32,2**38]]*len(ds)
    with concurrent.futures.ThreadPoolExecutor(len(ds)) as pool:
        fs=[pool.submit(run,d,jobs[i::len(ds)],a.seconds if a.mode=="bench" else 0,a.batch,a.lane,a.lanes) for i,d in enumerate(ds) if jobs[i::len(ds)]]
        print(json.dumps([r for f in fs for r in f.result()]))
