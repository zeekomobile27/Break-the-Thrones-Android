const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
async function journaled(call,uid,method,payload,docs){
 const request={...payload,requestId:randomUUID()},query={method,request};
 const before=await call(uid,'getPendingOperation',query);assert.equal(before.status,'NOT_FOUND');
 const result=await call(uid,method,request);
 assert.equal(result.journalReceipt.status,'ACCEPTED');assert.equal(result.journalReceipt.method,method);assert.equal(result.journalReceipt.requestId,request.requestId);
 const frozen=docs?structuredClone([...docs]):null;
 const receipt=await call(uid,'getPendingOperation',query);assert.equal(receipt.status,'ACCEPTED');assert.equal(receipt.recordedAtMs,result.journalReceipt.recordedAtMs);
 await assert.rejects(async()=>call(uid,method,request),e=>e.message==='JOURNAL_ALREADY_ACCEPTED');
 assert.equal((await call(uid,'closePendingOperation',query)).status,'ACCEPTED');
 if(docs)assert.deepEqual([...docs],frozen);
 console.log('PASS 102 journaled '+method+': atomic receipt, read, exact replay and accepted close');
 return result;
}
module.exports={journaled};
