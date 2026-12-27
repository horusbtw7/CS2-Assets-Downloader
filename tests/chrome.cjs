/* Node 22+ with playwright-core and Chrome for Testing. Isolated test profile only.
   node chrome.cjs "path/to/chrome.exe" "path/to/temporary/workdir"
   Supply two public CDN samples listed in README-tests.md inside workdir. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const extension = path.resolve(__dirname, '../extension');
const base = path.resolve(process.argv[3]);
const work = fs.mkdtempSync(path.join(base, 'trial-'));
const downloads = path.join(work, 'downloads');
fs.mkdirSync(downloads);
console.log(work);
const match = '1-94262435-7528-4624-899a-7fd822e29eb7';
const url = 'https://www.faceit.com/en/cs2/room/' + match + '/scoreboard';
const players = ['Magnojezzz','donk666','Razeeel','raWl666','frYeak','shukketxu','-Obvious-','gotyWYSH','fazovsky','Lisuken'];
const cdn = 'https://distribution.faceit-cdn.net/images/';
const samples = ['4c0783eb-4e1c-4548-8ded-9067e13e9e81.jpeg','af16c75c-407e-4b43-96e6-badf2646c806.jpeg'];
const sampleBytes = samples.map(f=>fs.readFileSync(path.join(base,f)));
const asset = i => cdn + samples[i%2] + '?width=30&height=30&fit=crop';
const custom = i => 'https://assets.faceit-cdn.net/'+(i>5?'users_avatars':'avatars')+'/player-'+i+'.jpeg';
const img = '<img alt="avatar" src="' + cdn + 'decoy.jpeg">';
function fixture(mode) {
  const p = players.slice();
  if (mode==='duplicate') p[9]=p[0];
  if (mode==='short') p.pop();
  const rows=p.map((name,i)=>{
    let src=asset(i);
    if(mode==='partial') {
      if(i===0) src=cdn+'default-avatar.png';
      if(i===1) src=cdn+'broken.jpeg';
      if(i===2) src='https://untrusted.invalid/avatars/photo.png';
    }
    const user=i===1 ? '<a href="/en/players/donk666">donk…</a>' : '<span>'+name+'</span>';
    let photo=mode==='mixed'
      ? '<img aria-label="avatar" src="'+custom(i)+'?w=30" srcset="'+custom(i)+'?w=30 30w, '+custom(i)+'?w=512 512w">'
      : '<img alt="avatar" src="'+src+'">';
    if(mode==='mixed' && i>5) {
      const origin=i%2?'https://faceit.com':'https://www.faceit.com';
      const label=name+(i%2?'’':"'")+'s avatar';
      photo='<img alt="'+label+'" src="'+origin+'/_next/image?url='+encodeURIComponent(custom(i))+'&w=30">';
    }
    return '<tr><td><svg></svg><div><img alt="Frame" src="'+cdn+'other.jpeg">'+photo+user+
      (i===9?'<span>KICKED</span>':'')+'</div></td><td><img alt="Skill level 10" src="'+cdn+'skill.jpeg">3500</td><td>2.3</td><td>13</td><td>9</td></tr>';
  });
  const table=(rows,team)=>(team?'<section>'+img+team+'<span>Team avg</span></section>':'')+'<table><thead><tr><th>Player</th><th>Rank</th><th>Rating</th><th>K</th><th>D</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>';
  return '<!doctype html><meta charset="utf-8"><aside>'+img+'Unrelated</aside><div>'+img+'donk666 Most Kills</div>'+
    (mode==='combined'?table(rows,''):table(rows.slice(0,5),'team_Magnojezzz')+table(rows.slice(5),'team_-Obvious-'))+
    '<table><tr><td>'+img+'Someone</td><td>1</td><td>1</td></tr></table>';
}
(async()=>{
  // Chrome's CDP override discards extension-specified subdirectories. Give this
  // disposable profile its own Downloads directory and exercise the normal path.
  const profile=path.join(work,'profile','Default');
  fs.mkdirSync(profile,{recursive:true});
  fs.writeFileSync(path.join(profile,'Preferences'),JSON.stringify({download:{default_directory:downloads}}));
  const context=await chromium.launchPersistentContext(path.join(work,'profile'), {
    executablePath:path.resolve(process.argv[2]), headless:true,
    args:['--enable-unsafe-extension-debugging','--disable-extensions-except='+extension,'--load-extension='+extension],
    acceptDownloads:'internal-browser-default'
  });
  try {
    const page=context.pages()[0];
    const root=await context.browser().newBrowserCDPSession();
    await root.send('Browser.setDownloadBehavior',{behavior:'default'});
    const sw=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker',{timeout:5000});
    const id=new URL(sw.url()).host;
    console.log(await root.send('Browser.getVersion').then(r=>r.product),id);
    let mode='full';
    const requests=[];
    let mixed=[];
    context.on('response', async res=>{
      const idx=samples.findIndex(f=>cdn+f===res.url());
      if (idx!==-1 && res.request().serviceWorker() && mode==='full' && process.env.LIVE==='1') {
        const bytes=await res.body();
        console.log('CDN',idx,bytes.length);
        sampleBytes[idx]=bytes;
      }
    });
    await context.route('**/*', async route=>{
      const request=route.request(), u=request.url();
      if(request.resourceType()==='document') return route.fulfill({contentType:'text/html',body:fixture(mode)});
      if(request.serviceWorker()){
        requests.push(u);
        if(mode==='mixed'){
          if(u===custom(0)) return route.fulfill({status:404,body:''});
          const i=players.findIndex((_,i)=>u===custom(i)+(i===0?'?w=512':''));
          if(i>=0) return route.fulfill({contentType:'application/octet-stream',body:mixed[i]});
        }
        const idx=samples.findIndex(f=>cdn+f===u);
        if(idx!==-1){
          if(process.env.LIVE==='1' && mode==='full') return route.continue();
          return route.fulfill({contentType:'image/jpeg',body:sampleBytes[idx]});
        }
        if(u===cdn+'broken.jpeg') return route.fulfill({contentType:'image/jpeg',body:'<html>Not an image</html>'});
      }
      return route.abort();
    });
    const {targetInfos}=await root.send('Target.getTargets',{filter:[{type:'tab'}]});
    assert.equal(targetInfos.length,1);
    const targetId=targetInfos[0].targetId;
    const click=()=>root.send('Extensions.triggerAction',{id,targetId});
    async function test(state,expected,location=url) {
      mode=state;
      requests.length=0;
      await page.goto(location);
      if(mode==='mixed'){
        const colors=await page.evaluate(()=>Array.from({length:10},(_,i)=>{
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=96+i;
          const ctx=canvas.getContext('2d');
          ctx.fillStyle='hsl('+i*30+',80%,50%)';
          ctx.fillRect(0,0,110,110);
          return canvas.toDataURL(i%2?'image/webp':'image/png').split(',')[1];
        }));
        mixed=colors.map(data=>Buffer.from(data,'base64'));
      }
      await click();
      if(state==='full') await click();
      const stop=Date.now()+45000;
      let last;
      do {
        last=await sw.evaluate(async()=>{
          const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
          const arg={tabId:tab.id};
          const text=await chrome.action.getBadgeText(arg);
          const title=await chrome.action.getTitle(arg);
          return {text,title};
        });
        if(last.text==='!' || last.title.includes('10 avatars saved') || last.title.includes('/10 saved.')) break;
        await new Promise(resolve=>setTimeout(resolve,150));
      } while(Date.now()<stop);
      console.log(state,last,'worker requests',requests.length);
      assert.equal(last.text,expected);
      if(expected==='10') assert.match(last.title,/10 avatars saved/);
      if(expected==='!' || state==='partial') assert.equal(await page.locator('[role="alert"]').innerText(),last.title);
      if(expected==='!') assert.equal(requests.length,0);
      if(state==='partial') assert.ok(['Magnojezzz','donk666','Razeeel'].every(n=>last.title.includes(n)));
      if(state==='mixed') {
        assert.equal(requests.length,11);
        assert.ok(requests.includes(custom(0)+'?w=512'));
      } else assert.ok(requests.every(u=>samples.some(f=>cdn+f===u)||u===cdn+'broken.jpeg'));
    }
    const folder=path.join(downloads,'FACEIT','team_Magnojezzz_vs_team_-Obvious-_94262435');
    const combinedFolder=path.join(downloads,'FACEIT','Magnojezzz_lobby_94262435');
    await test('full','10');
    console.log(await sw.evaluate(async()=> (await chrome.downloads.search({limit:1}))[0].filename));
    assert.deepEqual(fs.readdirSync(folder).sort(),players.map(p=>p+'.jpg').sort());
    for (const [i,n] of players.entries()){
      const actual=fs.readFileSync(path.join(folder,n+'.jpg'));
      assert.ok(actual.equals(sampleBytes[i%2]),n+' mismatches CDN original');
    }
    console.log('All ten filenames and byte comparisons passed');
    await test('combined','10');
    assert.deepEqual(fs.readdirSync(combinedFolder).sort(),players.map(p=>p+'.jpg').sort());
    await test('partial','7');
    assert.equal(fs.readdirSync(folder).length,10);
    await test('short','!');
    await test('duplicate','!');
    await test('wrong','!',url.replace('/scoreboard','/overview'));
    assert.equal(fs.readdirSync(folder).length,10);
    await test('mixed','10');
    for (const [i,n] of players.entries())
      assert.ok(fs.readFileSync(path.join(folder,n+(i%2?'.webp':'.png'))).equals(mixed[i]));
    assert.equal(fs.readdirSync(folder).length,20);
    console.log('Ten distinct mixed-format fixtures and largest fallback passed');
    console.log('PASS');
  } finally {await context.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
