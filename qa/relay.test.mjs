import {test} from "node:test";
import assert from "node:assert/strict";
import relay from "../frontend/api/relay.mjs";

function response() {
  return {headers:{}, setHeader(k,v){this.headers[k]=v}, status(s){this.code=s; return this},
    json(v){this.value=v}, send(v){this.value=v}};
}
test("unconfigured relay fails closed and never caches", async () => {
  delete process.env.FRAUDNET_API_ORIGIN;
  const r=response();
  await relay({method:"GET",query:{__route:"workspace"},headers:{}},r);
  assert.equal(r.code,503);
  assert.equal(r.headers["Cache-Control"],"private, no-store");
});
test("cross-origin write is rejected before forwarding", async () => {
  const r=response();
  await relay({method:"POST",query:{__route:"login"},headers:{host:"app.example.org",origin:"https://other.example.org"}},r);
  assert.equal(r.code,403);
});
test("only the investigation cookie reaches the fixed upstream", async (t) => {
  process.env.FRAUDNET_API_ORIGIN="https://api.example.org";
  t.after(()=>delete process.env.FRAUDNET_API_ORIGIN);
  t.mock.method(globalThis,"fetch",async (url, options)=>{
    assert.equal(url.href,"https://api.example.org/api/workspace?dataset_id=4");
    assert.equal(options.headers.get("cookie"),"__Host-fraudnet_session=abc");
    return Response.json({user:"demo"});
  });
  const r=response();
  await relay({method:"GET",query:{__route:"workspace", dataset_id:"4"},headers:{cookie:"other=123; __Host-fraudnet_session=abc"}},r);
  assert.equal(r.code,200);
  assert.deepEqual(JSON.parse(r.value.toString()),{user:"demo"});
});
