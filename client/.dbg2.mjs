import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: {width:320,height:740} });
for (let i=0;i<8;i++) {
  await p.goto('http://127.0.0.1:8080/app/');
  await p.getByRole('button', { name: 'گشودن دیوان' }).click();
  await p.getByRole('button', { name: 'رد کردن' }).click();
  await p.locator('.page__still').evaluate(i => i.decode());
  await p.waitForSelector('.reading[data-reveal="settled"]', { timeout: 30000 });
  await p.evaluate(()=>document.fonts.ready);
  await p.waitForTimeout(200);
  const m = await p.evaluate(()=>{
    const f=document.querySelector('.page__field');
    const hint=document.querySelector('.page__hint');
    return {n:document.querySelector('.page__number').textContent,
      h:f.scrollWidth-f.clientWidth, cw:f.clientWidth, sw:f.scrollWidth,
      size:getComputedStyle(document.querySelector('.couplet')).fontSize,
      layout:document.querySelector('.page__couplets').getAttribute('data-layout'),
      hint: hint ? {w:Math.round(hint.getBoundingClientRect().width), sw:hint.scrollWidth} : null};
  });
  console.log(i, JSON.stringify(m));
}
await b.close();
