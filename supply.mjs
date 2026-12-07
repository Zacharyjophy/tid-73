import assert from 'node:assert/strict';
// Upper bound with unlimited instantaneous work at each opening.
let issued=0;for(let t=0;t<=64800;t+=900){
 const open=Math.min(9344,128*(1+t/900));const attempted=10000;
 issued+=Math.min(attempted,open-issued);
 if(t<64800)assert(issued<9344);
}assert.equal(issued,9344);console.log("PASS: 10,000 logical devices per tide; earliest sellout 64800 seconds");
