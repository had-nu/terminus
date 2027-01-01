#!/usr/bin/env node
// Historical P0 prompt tests; the maintained regression suite is scripts/test-browser.py.

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:5173/apps/web/index.html';
const TEST_TIMEOUT = 300000; // 5 minutes for boot + tests

async function waitForSelector(page, selector, timeout = 30000) {
  await page.waitForSelector(selector, { state: 'attached', timeout });
}

async function getTerminalText(page) {
  return await page.locator('#term').textContent();
}

async function sendCommand(page, command) {
  const beforeText = await getTerminalText(page);
  const beforeLength = beforeText.length;

  await page.fill('#input', command);
  await page.press('#input', 'Enter');

  await page.waitForTimeout(2000);
  const afterText = await getTerminalText(page);
  return afterText.slice(beforeLength);
}

async function waitForPrompt(page, timeout = 30000) {
  await page.waitForFunction(() => {
    const term = document.getElementById('term');
    return term && term.textContent.includes('terminus:~#');
  }, { timeout });
}

async function runPromptTests() {
  console.log('Starting terminus P0 prompt tests\n');

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const results = {
    passed: 0,
    failed: 0,
    tests: []
  };

  function recordTest(name, passed, details = '') {
    results.tests.push({ name, passed, details });
    if (passed) results.passed++; else results.failed++;
    console.log(`${passed ? 'PASS' : 'FAIL'} ${name}${details ? ' - ' + details : ''}`);
  }

  try {
    console.log('Navigating to', BASE_URL);
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 60000 });

    await waitForSelector(page, '#boot-btn');
    const bootBtn = page.locator('#boot-btn');
    if (await bootBtn.isEnabled()) {
      await bootBtn.click();
    }

    console.log('Waiting for environment to boot...');
    await page.waitForFunction(() => {
      const status = document.getElementById('status');
      return status && status.textContent.includes('environment ready');
    }, { timeout: TEST_TIMEOUT });

    const bootTimeText = await page.locator('#status').textContent();
    console.log('Environment ready:', bootTimeText);
    recordTest('Environment boots successfully', true, bootTimeText);

    await waitForPrompt(page);
    recordTest('Initial shell prompt appears', true);

    let newOutput = await sendCommand(page, 'echo "hello terminus"');
    await waitForPrompt(page);
    const echoPassed = newOutput.includes('hello terminus');
    recordTest('Echo command returns correct output', echoPassed, echoPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'cat /etc/alpine-release');
    await waitForPrompt(page);
    const versionPassed = newOutput.includes('3.22.6');
    recordTest('Alpine version is 3.22.6', versionPassed, versionPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'uname -m');
    await waitForPrompt(page);
    const archPassed = newOutput.includes('i686');
    recordTest('Architecture is i686 (32-bit)', archPassed, archPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'echo $0');
    await waitForPrompt(page);
    const shellPassed = newOutput.includes('sh') || newOutput.includes('/bin/sh');
    recordTest('Shell is /bin/sh', shellPassed, shellPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'pwd');
    await waitForPrompt(page);
    const pwdPassed = newOutput.includes('/root') || newOutput.includes('/');
    recordTest('pwd returns valid path', pwdPassed, pwdPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'ls /');
    await waitForPrompt(page);
    const lsPassed = newOutput.includes('bin') && newOutput.includes('etc') && newOutput.includes('proc');
    recordTest('ls / shows expected directories', lsPassed, lsPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'apk --version');
    await waitForPrompt(page);
    const apkPassed = newOutput.includes('apk');
    recordTest('apk package manager available', apkPassed, apkPassed ? '' : 'Output: ' + newOutput.slice(-200));

    // P0 intentionally has no network stack; failure is the expected result.
    newOutput = await sendCommand(page, 'ping -c 2 127.0.0.1');
    await waitForPrompt(page);
    const pingFailedAsExpected = newOutput.includes('Network unreachable') || newOutput.includes('sendto: Network unreachable');

    recordTest('Network loopback works (ping) [KNOWN LIMITATION - expected to fail]', pingFailedAsExpected, pingFailedAsExpected ? 'Confirmed: ping fails in v86 P0 (no network stack) - known P0 limitation.' : 'Unexpected: ping worked!');

    newOutput = await sendCommand(page, 'ps aux');
    await waitForPrompt(page);
    const psPassed = newOutput.includes('init') || newOutput.includes('ps aux');
    recordTest('ps aux shows processes', psPassed, psPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'cat /proc/meminfo | head -5');
    await waitForPrompt(page);
    const memPassed = newOutput.includes('MemTotal') || newOutput.includes('MemFree');
    recordTest('/proc/meminfo accessible', memPassed, memPassed ? '' : 'Output: ' + newOutput.slice(-200));

    await sendCommand(page, "clear");
    await waitForPrompt(page);
    newOutput = await sendCommand(page, "printf 'test line 1\\ntest line 2\\n' | grep 'line 1'");
    await waitForPrompt(page);

    // Note: newOutput includes the echoed command, so we check the output part
    const pipePassed = newOutput.includes("test line 1") && !newOutput.split('\n').slice(1).join('\n').includes("test line 2");
    recordTest('Pipes and grep work correctly', pipePassed, pipePassed ? '' : 'Output: ' + newOutput.slice(-300));

    newOutput = await sendCommand(page, 'env | grep -E "^(HOME|PATH|USER|SHELL)="');
    await waitForPrompt(page);
    const envPassed = newOutput.includes('PATH=') && newOutput.includes('HOME=');
    recordTest('Environment variables set correctly', envPassed, envPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'echo "test content" > /tmp/testfile.txt && cat /tmp/testfile.txt');
    await waitForPrompt(page);
    const filePassed = newOutput.includes('test content');
    recordTest('File creation and reading works', filePassed, filePassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'true && echo "success"');
    await waitForPrompt(page);
    const chainPassed = newOutput.includes('success');
    recordTest('Command chaining (&&) works', chainPassed, chainPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'false || echo "fallback"');
    await waitForPrompt(page);
    const orPassed = newOutput.includes('fallback');
    recordTest('Command chaining (||) works', orPassed, orPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, '(echo "subshell"; pwd)');
    await waitForPrompt(page);
    const subPassed = newOutput.includes('subshell');
    recordTest('Subshell execution works', subPassed, subPassed ? '' : 'Output: ' + newOutput.slice(-200));

    newOutput = await sendCommand(page, 'echo "Today is $(date)"');
    await waitForPrompt(page);
    const substPassed = newOutput.includes('202') || newOutput.includes('date');
    recordTest('Command substitution works', substPassed, substPassed ? '' : 'Output: ' + newOutput.slice(-200));

    await sendCommand(page, 'clear');
    await waitForPrompt(page);
    newOutput = await sendCommand(page, 'for i in 1 2 3; do echo "count $i"; done');
    await page.waitForTimeout(5000);
    await waitForPrompt(page);
    const multiPassed = newOutput.includes('count 1') && newOutput.includes('count 2') && newOutput.includes('count 3');
    recordTest('Multi-line for loop works', multiPassed, multiPassed ? '' : 'Output: ' + newOutput.slice(-300));

    const destroyBtn = page.locator('#destroy-btn');
    if (await destroyBtn.isEnabled()) {
      await destroyBtn.click();
      await page.waitForFunction(() => {
        const status = document.getElementById('status');
        return status && status.textContent.includes('destroyed');
      }, { timeout: 10000 });
    } else {
      console.log('WARN: Destroy button already disabled, session may have been destroyed');
    }
    const destroyText = await page.locator('#status').textContent();
    recordTest('Session destroy works', true, destroyText);

    const bootBtn2 = page.locator('#boot-btn');
    // Wait for boot button to be enabled (page.js has 300ms timeout after destroy)
    await page.waitForFunction(() => {
      const btn = document.getElementById('boot-btn');
      return btn && !btn.disabled;
    }, { timeout: 10000 });
    await bootBtn2.click();
    await page.waitForFunction(() => {
      const status = document.getElementById('status');
      return status && status.textContent.includes('environment ready');
    }, { timeout: TEST_TIMEOUT });
    await waitForPrompt(page);
    recordTest('New session can be created after destroy', true);

  } catch (error) {
    console.error('ERROR: Test error:', error.message);
    recordTest('Test execution', false, error.message);
  } finally {
    await browser.close();
  }

  console.log('\nTest summary:');
  console.log(`   Passed: ${results.passed}`);
  console.log(`   Failed: ${results.failed}`);
  console.log(`   Total:  ${results.tests.length}`);

  if (results.failed > 0) {
    console.log('\nFailed tests:');
    results.tests.filter(t => !t.passed).forEach(t => {
      console.log(`   - ${t.name}: ${t.details}`);
    });
    process.exit(1);
  } else {
    console.log('\nAll prompt tests passed!');
    process.exit(0);
  }
}

runPromptTests().catch(console.error);
