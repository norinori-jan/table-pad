'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
    // The workspace navigation must exist on the very first page load, before SW control/reload.
    await page.locator('#tp-workspace-nav [data-workspace="music"]').waitFor({ timeout: 15000 });
    await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) throw new Error('SERVICE_WORKER_UNAVAILABLE');
      await navigator.serviceWorker.ready;
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#tp-workspace-nav [data-workspace="music"]').waitFor({ timeout: 15000 });
    await page.locator('#tp-workspace-nav [data-workspace="music"]').click();
    await page.locator('#mpr-root').waitFor({ state: 'visible' });

    await page.locator('#mpr-new').click();
    await page.locator('#mpr-title').fill('Browser integration test');
    await page.locator('#mpr-text').fill('Instrumental blues. Repeat scope is undecided.');
    await page.locator('#mpr-save').click();
    await page.locator('#mpr-category').selectOption('unresolved');
    await page.locator('#mpr-field').fill('design.timeline.repeatPolicy');
    await page.locator('#mpr-question').fill('Which repeat scope?');
    await page.locator('#mpr-options').fill('bar-12-only\\nwhole-12-bars');
    await page.locator('#mpr-add-fact').click();
    await page.locator('[data-question-answer="question_repeat"]').selectOption('whole-12-bars');
    await page.locator('[data-resolve-question="question_repeat"]').click();
    const resolved = await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('tp_music_prompt_research_v1'));
      const record = data.records[0];
      return {
        questionStatus: record.unresolved[0].status,
        answer: record.unresolved[0].answer,
        designValue: record.design.timeline.repeatPolicy.value,
        answerFactOrigin: record.facts.find(f => f.id === record.unresolved[0].resolvedFactId).origin
      };
    });
    assert.deepEqual(resolved, {
      questionStatus: 'resolved',
      answer: 'whole-12-bars',
      designValue: 'whole-12-bars',
      answerFactOrigin: 'user_answer'
    });

    await page.locator('#mpr-nav [data-page="compare"]').click();
    await page.locator('#mpr-ob-service').selectOption('Suno');
    await page.locator('#mpr-ob-lyrics').fill('Lyrics match the prompt tone.');
    await page.locator('#mpr-ob-save').click();
    await page.locator('#mpr-nav [data-page="compare"]').waitFor();
    assert.equal(await page.locator('#mpr-content .panel h3').filter({ hasText: 'サービス別比較' }).count(), 1);
    assert.equal(await page.locator('#mpr-content .panel h3').filter({ hasText: '生成結果の比較' }).count(), 0);

    await page.locator('#mpr-nav [data-page="review"]').click();
    await page.locator('#mpr-category').selectOption('interpretation');
    await page.locator('#mpr-field').fill('design.basic.genre');
    await page.locator('#mpr-value').fill('blues');
    await page.locator('#mpr-add-fact').click();
    await page.locator('[data-confirm-fact]').first().click();
    const design = await page.evaluate(() => JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')).records[0].design.basic.genre.value);
    assert.equal(design, 'blues');
    assert.deepEqual(errors, []);
    process.stdout.write('Browser integration passed: workspace, question resolution, design mapping, observation comparison, no page errors.\\n');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
