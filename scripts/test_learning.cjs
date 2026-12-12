// 使用已安装的 Playwright 和 Chrome 检查本地打开、离线学习与复习路径。
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const url=pathToFileURL(path.join(__dirname,'../index.html')).href;
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true});
  const errors=[];
  try{
    const p=await b.newPage({offline:true,viewport:{width:1366,height:850}});
    p.on('pageerror',e=>errors.push(e.message));
    p.on('requestfailed',r=>errors.push(r.url().slice(-90)));
    p.setDefaultTimeout(5000);
    const click=s=>p.locator(s).first().click();
    const read=s=>p.locator(s).first().innerText();
    const shot=async n=>{await p.waitForTimeout(200);if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,n+'.png')});};
    const nav=s=>click('nav [data-scroll="'+s+'"]');
    const send=async v=>{await p.fill('#final-answer-input',v);await click('#send');};
    await p.goto(url);
    await p.evaluate(()=>MathJax.startup.promise);
    for(const c of ['2.95','3','3.05']){
      await p.locator('#mvt-slider').evaluate((s,c)=>{s.value=c;s.dispatchEvent(new Event('input'));},c);
      assert.equal((await read('#mvt-status')).includes('平行'),c==='3');
    }
    await click('#hero-demo-ch13');
    await p.fill('#input','先求平均变化率。');
    await click('#hint-btn');
    await p.reload();
    assert.equal(await p.inputValue('#input'),'先求平均变化率。');
    assert.match(await read('#hint-btn'),/2\/3/);
    await send('6');
    assert.match(await read('#chatlog'),/割线斜率/);
    await shot('wrong');
    await send('3');
    assert.match(await read('#chatlog'),/最终结果正确/);
    await nav('review');await shot('review');
    assert.equal(await p.locator('.wrong-card').count(),1);
    await click('[data-w-transfer]');
    await p.getByLabel('左导数').selectOption({label:'−1'});
    await p.getByLabel('右导数',{exact:true}).selectOption({label:'1'});
    await p.getByLabel('结论',{exact:true}).selectOption({label:'不能用罗尔定理'});
    await click('#send');
    assert.match(await read('#chatlog'),/换题通过/);
    await nav('review');
    assert.equal(await p.locator('.wrong-card.verified').count(),1);
    await click('[data-redo]');
    assert.equal(await p.inputValue('#input'),'');
    assert.doesNotMatch(await read('#chatlog'),/最终结果正确/);
    await nav('home');await p.fill('#home-search','第5章');await click('#search-form button');
    assert.equal(await p.locator('.chapter-card').count(),1);
    await click('[data-nav-ask="ch5"]');
    assert.equal(await p.locator('.q-item').count(),11);
    await p.selectOption('#level','中档');
    assert.equal(await p.locator('.q-item').count(),4);
    await shot('bank');
    await click('[data-pick-q="guide-ch5-b7"]');
    await click('#solution');
    assert.match(await read('#chatlog'),/不在曲线上/);
    await click('#collect');
    await nav('review');
    await click('[data-w-transfer]');
    assert.match(await read('#question'),/第5章 B8/);
    await nav('nav');await p.fill('#chapter-search','');await shot('nav');
    assert.equal(await p.locator('.chapter-card').count(),37);
    await p.setViewportSize({width:390,height:844});
    await click('[data-nav-ask="ch13"]');await shot('phone-bank');
    await p.selectOption('#level','基础');
    await click('#check-only');
    assert.equal(await p.locator('.q-item').count(),2);
    await click('#load-random');
    assert.match(await read('#question'),/第13章 A/);
    await click('[data-pane="guide"]');
    assert.equal(await p.inputValue('#guide-chapter-select'),'ch13');
    await click('.back-chat');
    await click('#theme-btn');
    await click('#solution');await shot('phone-solution');
    await click('#unload-q-btn');
    await p.fill('#input','极限');await click('#send');
    assert.match(await read('#chatlog'),/第2章/);
    for (const w of [320,390,760,920,1280]) {
      await p.setViewportSize({width:w,height:800});
      for(const k of ['home','nav','chat','review']){
        await nav(k);
        assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),w+' '+k);
      }
    }
    console.log('PASS: offline desktop and phone study routes, drafts, feedback, transfer, search, filters, widths');
    const audit=await p.evaluate(async()=>{
      const bank=SX_QUESTION_BANK;
      const guide=bank.getGuideExercises();
      const chapters=STUDY_GUIDE_INDEX.chapters;
      const data=[...bank.CORE_QUESTIONS,...guide];
      const bad=[],forms=[];
      for(const q of data){
        if(!q.text||bank.findById(q.id).text!==q.text||(q.id.startsWith('guide-')&&!q.solution))bad.push(q.id);
        forms.push(q.text,q.solution||'',...q.conditions,...q.hints);
      }
      for(const ch of chapters){
        forms.push(ch.summary,...ch.commonPitfalls,...ch.keyDefinitions);
        for(const f of ch.figs){const img=new Image();img.src=f.file;await img.decode();}
      }
      const formulas=new Set();
      for (const t of forms){
        for(const m of t.matchAll(/\\\((.*?)\\\)|\\\[(.*?)\\\]|\$([^$]+)\$/gs)) formulas.add(m[1]||m[2]||m[3]);
        if(t.split('\\(').length!==t.split('\\)').length)bad.push(t.slice(0,60));
      }
      for(const tex of formulas){
        const node=await MathJax.tex2svgPromise(tex);
        const failed=node.querySelector('[data-mml-node=merror],[data-mjx-error],[fill=red]');
        if(failed)bad.push(tex+' '+failed.getAttribute('data-mjx-error'));
      }
      return {formulas:formulas.size,bad,guide:guide.length,core:bank.CORE_QUESTIONS.length,unique:new Set(data.map(q=>q.id)).size};
    });
    // 模拟服务响应，不持有真实密钥，也不与外部模型通信。
    let sent=0;
    await p.route('https://practice.invalid/**',async route=>{
      sent++;
      const reply='| 步骤 | 应得分 | 学生得分 | 说明 |\n|---|---|---|---|\n| 推导 | 10 | 10 | 正确 |\n| 合计 | 10 | 10 | 正确 |';
      await route.fulfill({contentType:'text/event-stream',headers:{'access-control-allow-origin':'*'},body:'data: '+JSON.stringify({choices:[{delta:{content:reply}}]})+'\n\ndata: [DONE]\n\n'});
    });
    await p.setViewportSize({width:1250,height:840});
    await nav('home');await click('#hero-demo-ch13');await click('#settings-btn');
    await p.fill('#set-base','https://practice.invalid');
    await p.fill('#set-key','fake-testing-value');
    await click('#set-save');
    await click('#quick-grade-btn');
    const count=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('sx-v2-records')).length);
    const before=await count();
    await p.fill('#input','由中值定理，2c=6，解出 c=3。');
    await send('3');
    await p.waitForSelector('#thinking.hidden',{state:'attached'});
    assert.equal(sent,1);
    assert.equal(await count(),before+1);
    assert.ok(!(await p.evaluate(()=>JSON.stringify(localStorage))).includes('fake-testing-value'));
    assert.match(await read('#chatlog'),/合计/);
    await shot('mock');
    console.log('PASS: mocked SSE response, no duplicate record, session-only key');
    console.log(audit, errors);
    assert.equal(audit.unique,384);
    assert.deepEqual(audit.bad,[]);
    assert.deepEqual(errors,[]);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

