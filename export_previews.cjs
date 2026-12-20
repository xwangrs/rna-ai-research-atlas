// Render the offline file locally. With no view IDs, export all PNGs and the linked PDF.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const {existsSync,mkdirSync}=require('node:fs');
const url=pathToFileURL(resolve(__dirname,'打开图谱.html')).href+'?lang=dual';
const macChrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath=process.env.CHROME_PATH || (existsSync(macChrome) ? macChrome : undefined);
const viewport={width:1680,height:990};
const artwork={main:'研究全图',lennart:'Lennart的研究',probe:'反应性预测',recent:'2026年进展',iron:'铁蛋白案例'};
const selected=process.argv.slice(2);
const style=`
  .controls,.header-tools,.chevron,.root .study-trigger,.lens-link {display:none!important}
  #viewport {inset:0!important;background-image:radial-gradient(#91a9ad40 .8px,transparent .8px)}
  .app-header {padding-inline:44px;min-height:90px;height:90px;}
  .brand strong.parallel {font-size:23px;}
  .brand strong.parallel .copy-en {font-size:16px;margin-top:5px;}
  .brand svg {width:46px;height:46px;}
  #modes {--arrow-space:34px;--nav-gap:22px;}
  .mode {font-size:18px;padding:10px 16px;}
  .mode .copy-en {font-size:15px;margin-top:4px;}
  .snap {border-left:1px solid #cadbd7;padding:10px 0 10px 22px;color:#317467;font-size:18px;font-weight:550;font-variant-numeric:tabular-nums;}
  .view-target::after {display:none;}
  .view-target {padding-right:0;}
  .study {padding-right:15px;}
  .pdf-destination {position:absolute;inset:0;display:block;}
  .graph-node {box-shadow:none;}
`;
async function book(browser,sections,theme) {
  const doc=await browser.newPage({viewport});
  const pdfDir=resolve(__dirname,'output','pdf');
  mkdirSync(pdfDir,{recursive:true});
  await doc.setContent(`<!doctype html><html lang="zh-CN" data-language="dual"><head><meta charset="utf-8">
    <title>RNA 与 AI 研究图谱 · RNA &amp; AI Research Atlas</title>
    <style>${theme}\n${style}
      @page {size:1680px 990px;margin:0}
      html,body {display:block;height:auto;overflow:visible;margin:0;print-color-adjust:exact;-webkit-print-color-adjust:exact;}
      .printed {display:flex;flex-direction:column;position:relative;overflow:hidden;width:1680px;height:990px;break-inside:avoid;}
      .printed+.printed {break-before:page;}
      #viewport {background-image:none;}
      .printed .brand {text-decoration:none;color:inherit;}
      .printed #world {will-change:auto;}
    </style></head><body>${sections.join('')}</body></html>`);
  await doc.evaluate(()=>document.fonts.ready);
  await doc.pdf({path:resolve(pdfDir,'RNA与AI研究图谱-中英双语.pdf'),width:'1680px',height:'990px',preferCSSPageSize:true,printBackground:true,tagged:true});
  await doc.close();
}
(async()=>{
  const browser=await chromium.launch({executablePath,headless:true,args:['--disable-gpu']});
  try{
    const shot=await browser.newPage({viewport,deviceScaleFactor:2});
    await shot.goto(url);
    await shot.waitForSelector('#node-root');
    await shot.addStyleTag({content:style});
    await shot.evaluate(()=>document.fonts.ready);
    // Use the same reading order and navigation for the interactive map and the book.
    const pages=await shot.locator('#modes .mode').evaluateAll(btns=>btns.map(btn=>btn.dataset.id));
    if (pages.length!==Object.keys(artwork).length || pages.some(id=>!artwork[id]))throw Error('Unexpected atlas navigation');
    const sections=[];
    for (const [i,tab] of pages.entries()){
      const name=artwork[tab];
      if(selected.length && !selected.includes(tab))continue;
      await shot.evaluate(({tab,index,total})=>{
        document.querySelector('[data-id='+tab+']').click();
        document.querySelector('.snap')?.remove();
        const counter=document.createElement('div');
        counter.className='snap';
        counter.textContent=String(index).padStart(2,'0')+' / '+String(total).padStart(2,'0');
        document.querySelector('.app-header').append(counter);
      },{tab,index:i+1,total:pages.length});
      await shot.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      await shot.screenshot({path:resolve(__dirname,name+'.png')});
      if(selected.length)continue;
      sections.push(await shot.evaluate(tab=>{
        const paperData=JSON.parse(document.getElementById('atlas-data').textContent);
        const section=document.createElement('section');
        section.className='printed';
        section.id='sheet-'+tab;
        section.append(document.querySelector('.app-header').cloneNode(true),document.querySelector('.workspace').cloneNode(true));
        section.querySelectorAll('.header-tools,.controls,.status,#edge-hits,.study-trigger:not(.study .study-trigger)').forEach(el=>el.remove());
        for(const btn of section.querySelectorAll('#modes .mode')){
          const current=btn.dataset.id===tab;
          const dest=document.createElement(current?'span':'a');
          dest.className='mode';
          dest.dataset.id=btn.dataset.id;
          dest.setAttribute('aria-pressed',String(current));
          dest.setAttribute('aria-label',btn.getAttribute('aria-label'));
          if(!current)dest.href='#sheet-'+btn.dataset.id;
          dest.append(btn.querySelector('.mode-name'));
          btn.replaceWith(dest);
        }
        for(const link of section.querySelectorAll('.view-target')){
          link.href='#sheet-'+link.dataset.topic;
        }
        const header=section.querySelector('.brand');
        const home=document.createElement('a');
        home.className='brand';
        home.href='#sheet-main';
        home.innerHTML=header.innerHTML;
        header.replaceWith(home);
        const jumps={what:'iron',why:'probe',change:'lennart',perturb:'lennart',window:'lennart',inverse:'recent','l-start':'probe','l-test':'probe','f-impact':'lennart','f-screen':'lennart','f-read':'lennart','f-state':'lennart',focus:'lennart',repeat:'lennart',score:'lennart',cause:'lennart',bridge:'iron',challenge:'main'};
        for(const card of section.querySelectorAll('.graph-node')){
          const node=paperData.nodes.find(n=>n.id===card.dataset.node);
          const target=node.id==='root'?(tab==='main'?'recent':'main'):jumps[node.id];
          const href=target?'#sheet-'+target:paperData.papers[node.refs[0]]?.url;
          if(!href||target===tab)continue;
          const a=document.createElement('a');
          a.href=href;
          a.className='pdf-destination';
          a.setAttribute('aria-label',node.title);
          // Reserve the two reading links on the right of the overview.
          if(node.id==='root' && tab==='main')a.style.right='65%';
          card.append(a);
        }
        return section.outerHTML;
      },tab));
    }
    if(!selected.length)await book(browser,sections,await shot.locator('style').first().textContent());
    await shot.close();
  }finally{
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
