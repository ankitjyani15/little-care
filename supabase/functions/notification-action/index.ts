import { json, rpc } from '../_shared/runtime.ts';

// Capability authorization, not account session. No cookies and no arbitrary actions.
const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type, apikey'};
Deno.serve(async request=>{
  if(request.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
  if(request.method!=='POST') return json({error:'Method not allowed'},405,cors);
  try {
    const text=await request.text();
    if(text.length>1024) return json({error:'Invalid action'},400,cors);
    const body=JSON.parse(text) as {token?:unknown;action?:unknown};
    if(typeof body.token!=='string'|| !/^[a-f0-9]{64}$/.test(body.token)|| (body.action!=='taken'&&body.action!=='snooze'))
      return json({error:'Invalid action'},400,cors);
    const ok=await rpc('lc_push_action',{p_token:body.token,p_action:body.action});
    return json({ok:ok===true},ok===true?200:403,cors);
  } catch { return json({error:'Action unavailable'},503,cors); }
});
