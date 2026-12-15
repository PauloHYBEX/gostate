const {test}=require('node:test');
const assert=require('node:assert/strict');
const {signArtifactUrl,verifyArtifactToken}=require('../dist/shared/artifact-url');
const {verifyQaMediaToken}=require('../dist/modules/qa-hub/qa-sync.service');

test('link assinado permite somente o arquivo e a execução originais',()=>{
 const url=signArtifactUrl({execution_id:'execution-a',filename:'step-1.png',url:'/api/artifacts/execution-a/step-1.png'}).url;
 const token=new URL(url,'http://localhost').searchParams.get('artifact_token');
 assert.equal(verifyArtifactToken(token,'execution-a','step-1.png'),true);
 assert.equal(verifyArtifactToken(token,'execution-b','step-1.png'),false);
 assert.equal(verifyArtifactToken(token,'execution-a','step-2.png'),false);
 assert.equal(verifyArtifactToken('invalid','execution-a','step-1.png'),false);

 const qaUrl=signArtifactUrl({execution_id:'execution-qa',filename:'01_shot.png',url:'/api/qa-hub/media/evidencias/sprint_03_11/spec/01_shot.png'}).url;
 const parsedQa=new URL(qaUrl,'http://localhost');
 assert.equal(parsedQa.searchParams.get('artifact_token'),null);
 assert.equal(verifyQaMediaToken(parsedQa.searchParams.get('media_token'),'evidencias/sprint_03_11/spec/01_shot.png'),true);
});
