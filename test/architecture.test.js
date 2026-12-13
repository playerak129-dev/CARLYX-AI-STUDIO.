const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readConfig}=require("../src/config");
const {validateMessages}=require("../src/validation/messages");
const {InMemoryRateLimiter}=require("../src/security/rate-limiter");
const {hasValidAccess}=require("../src/security/access");
const {createQwenReply}=require("../src/providers/qwen");

test("configuration rejects invalid ports and non-HTTPS provider endpoints",()=>{
  assert.throws(()=>readConfig({PORT:"70000"}),/PORT/);
  assert.throws(()=>readConfig({QWEN_BASE_URL:"http://example.com"}),/HTTPS/);
  assert.equal(readConfig({}).port,3000);
});

test("message validation enforces roles, count and size",()=>{
  assert.deepEqual(validateMessages([{role:"user",content:"  hello  "}]).messages,[{role:"user",content:"hello"}]);
  assert.ok(validateMessages([{role:"system",content:"inject"}]).error);
  assert.ok(validateMessages([{role:"user",content:"x".repeat(12001)}]).error);
  assert.ok(validateMessages([]).error);
});

test("in-memory limiter resets after its configured window",()=>{
  const limiter=new InMemoryRateLimiter({windowMs:1000,maxRequests:2});
  assert.equal(limiter.isLimited("client",100),false);
  assert.equal(limiter.isLimited("client",200),false);
  assert.equal(limiter.isLimited("client",300),true);
  assert.equal(limiter.isLimited("client",1200),false);
});

test("access check accepts only the matching bearer token",()=>{
  const token="test-shared-token-that-is-longer-than-thirty-two";
  assert.equal(hasValidAccess({headers:{authorization:"Bearer "+token}},token),true);
  assert.equal(hasValidAccess({headers:{authorization:"Bearer wrong"}},token),false);
  assert.equal(hasValidAccess({headers:{}},token),false);
});

test("Qwen adapter maps a successful provider response",async()=>{
  const config={qwenApiKey:"test-key",qwenBaseUrl:"https://example.com/v1",qwenModel:"test-model",qwenTimeoutMs:1000};
  const result=await createQwenReply({messages:[{role:"user",content:"hello"}],config,fetchImpl:async(url,options)=>{
    assert.match(url,/chat\/completions$/);
    assert.equal(options.headers.Authorization,"Bearer test-key");
    return {ok:true,status:200,json:async()=>({model:"test-model",choices:[{message:{content:"Bonjour"}}]})};
  }});
  assert.equal(result.status,200);
  assert.equal(result.body.reply,"Bonjour");
});
