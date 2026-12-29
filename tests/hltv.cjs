const fs = require('node:fs');
const path = require('node:path');
const url = 'https://www.hltv.org/matches/2400792/furia-vs-spirit-pgl-major-singapore-2026';
const teams = ['FURIA','Spirit'];
const players = [
  ['molodoy','KZ'],['FalleN','BR'],['KSCERATO','BR'],['yuurih','BR'],['YEKINDAR','LV'],
  ['sh1ro','RU'],['tN1R','BY'],['donk','RU'],['magixx','RU'],['zont1x','UA']
];
const logoURL = name => 'https://img-cdn.hltv.org/teamlogo/'+name.toLowerCase()+'.svg';
const flagURL = code => 'https://www.hltv.org/img/static/flags/30x20/'+code+'.gif';

const secondURL = 'https://www.hltv.org/matches/1234567/alpha-vs-beta';
const pngURL = name => logoURL(name).replace('.svg','.png');
const lineupOrder = [[1,3,2,4,0],[5,8,7,6,9]];
const portraitURL = i=>'https://img-cdn.hltv.org/playerbodyshot/person-'+i+'.png';
function lineups(mode) {
  return '<section class="lineups" id="lineups">'+lineupOrder.map(order=>{
    const photos=order.map(i=>{
      let src=portraitURL(i)+'?bg=3e4c54&amp;h=125&amp;rect=50,20,150,150&amp;s=test';
      if(mode==='missing' && i===2) src='https://untrusted.invalid/playerbodyshot/bad.png';
      const picture=i%2 ? '<img data-src="'+src+'">' : '<div class="player-image" style="background-image:url('+src+')"></div>';
      return '<td><img src="'+flagURL('XX')+'">'+picture+'</td>';
    }).join('');
    const names=order.map(i=>'<td class="flagAlign" '+(i===3?'':'data-player-id="'+(i+1)+'"')+'><span class="text-ellipsis">'+
      (i===5?'altered':players[i][0])+'</span></td>').join('');
    return '<div class="players"><table><tr>'+photos+'</tr><tr>'+names+'</tr></table></div>';
  }).join('')+'</section><aside><img src="'+portraitURL(100)+'"></aside>';
}
function fixture(mode) {
  if (mode === 'raster') {
    return fixture('hltv').replaceAll('FURIA','Alpha').replaceAll('Spirit','Beta')
      .replaceAll('furia.svg','alpha.png').replaceAll('spirit.svg','beta.png')
      .replaceAll('molodoy','M1').replaceAll('FalleN','M2')
      .replaceAll('30x20/','30x20/test-');
  }
  const table = (team,index,decoy=false) => {
    const name = decoy ? 'other' : team;
    return '<table class="stats-table totalstats"><tr><th>'+
      '<img class="day-only" alt="'+team+'" src="'+logoURL('wrong')+'">'+
      '<img class="night-only" alt="'+team+'" src="'+logoURL(name)+'?w=50&amp;s=abc">'+
      '<a href="/team/'+(index+1)+'/slug">'+team+'</a></th><th>K-D</th><th>ADR</th></tr>'+
      players.slice(index*5,index*5+5).map(([nick,cc],i) => '<tr><td class="players">'+
        (mode==='missing' && nick==='donk' ? '' : '<img class="flag" title="'+cc+'" src="'+flagURL(decoy?'XX':cc)+'">')+
        '<a href="/stats/players/'+(index*5+i+1)+'/slug"><span class="player-full">First &apos;<span class="player-nick">'+nick+
        '</span>&apos; Last</span><span class="player-short">'+nick+'</span></a></td><td>18-15</td><td>98</td></tr>').join('')+'</table>';
  };
  return '<!doctype html><style>.day-only,.player-short,#all-content{display:none}</style>'+
    '<aside><img src="'+flagURL('XX')+'"></aside><div id="match-stats"><h2>Match stats</h2>'+
    '<div id="ancient-content">'+teams.map((t,i)=>table(t,i,true)).join('')+'</div>'+
    (mode==='absent' ? '' : '<div id="all-content" class="stats-content">'+
    teams.map((t,i)=>table(t,i)+table(t,i,true).replace("totalstats","ctstats")).join('')+'</div>')+'</div>'+lineups(mode);
}

async function media(page) {
  const files = new Map();
  const base = process.env.HLTV_MEDIA;
  for (const team of teams) {
    const sample = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="38" fill="'+
      (team==='Spirit'?'white':'black')+'"/></svg>';
    const body = base ? fs.readFileSync(path.join(base,team.toLowerCase()+'.svg')) : Buffer.from(sample);
    files.set(logoURL(team), {body,contentType:'image/svg+xml'});
  }
  for (const cc of new Set(players.map(p=>p[1]))) {
    const body = base ? fs.readFileSync(path.join(base,cc.toLowerCase()+'.png')) : Buffer.from(await page.evaluate(cc=>{
      const c=document.createElement('canvas');
      c.width=150; c.height=100;
      const ctx=c.getContext('2d');
      ctx.fillStyle='hsl('+cc.charCodeAt(0)*11+',60%,50%)';
      ctx.fillRect(0,0,150,100);
      ctx.fillStyle='white';
      ctx.fillText(cc,30,35);
      return c.toDataURL().split(',')[1];
    },cc),'base64');
    files.set(flagURL(cc), {body,contentType:'image/png'});
  }
  for (const team of ['Alpha','Beta']) {
    const data = await page.evaluate(team=>{
      const c=document.createElement('canvas');
      c.width=300; c.height=280;
      const ctx=c.getContext('2d');
      ctx.fillStyle=team==='Alpha'?'#ca4':'#49b';
      ctx.fillRect(20,20,200,200);
      return c.toDataURL().split(',')[1];
    },team);
    files.set(pngURL(team),{body:Buffer.from(data,'base64'),contentType:'image/png'});
  }
  // 30 × 20 GIF with a two-colour palette and one clear code per pixel.
  for (const code of new Set(players.map(p=>p[1]))) {
    const bytes = [71,73,70,56,57,97,30,0,20,0,128,0,0,code.charCodeAt(0),75,130,255,255,255,
      44,0,0,0,0,30,0,20,0,0,2];
    const pixels = [];
    let bits=0, value=0;
    for (let i=0; i<=1200; i++) {
      const symbol=i===1200?5:i%2===0?4:Number(i>600);
      value |= symbol << bits;
      bits+=3;
      if (bits>=8) {pixels.push(value & 255); bits-=8; value>>=8;}
    }
    if(bits) pixels.push(value);
    while(pixels.length) {
      const block=pixels.splice(0,255);
      bytes.push(block.length,...block);
    }
    files.set(flagURL('test-'+code),{body:Buffer.from([...bytes,0,59]),contentType:'image/gif'});
  }
  const screenshot=process.env.LINEUP_SAMPLE && fs.readFileSync(process.env.LINEUP_SAMPLE).toString('base64');
  // For visual review only, use the supplied lineup screenshot as a sprite sheet.
  // Automated verification defaults to distinct transparent PNG test images.
  const portraits=await page.evaluate(async ({screenshot,order})=>{
    const sheet=new Image();
    if(screenshot) {sheet.src='data:image/png;base64,'+screenshot;await sheet.decode();}
    return Array.from({length:10},(_,i)=>{
      const canvas=document.createElement('canvas');
      canvas.width=screenshot?129:300+i; canvas.height=screenshot?130:400+i;
      const ctx=canvas.getContext('2d');
      if(screenshot){
        const slot=order.indexOf(i);
        ctx.drawImage(sheet,107+138.8*(slot%5),123+220*Math.floor(slot/5),129,130,0,0,129,130);
      } else {
        ctx.fillStyle='hsl('+i*31+',45%,60%)';
        ctx.fillRect(10,80,240,340);
      }
      return canvas.toDataURL().split(',')[1];
    });
  },{screenshot,order:lineupOrder.flat()});
  portraits.forEach((data,i)=>files.set(portraitURL(i),{body:Buffer.from(data,'base64'),contentType:'image/png'}));
  return files;
}
module.exports={portraitURL,url,secondURL,pngURL,teams,players,fixture,media,logoURL,flagURL};
