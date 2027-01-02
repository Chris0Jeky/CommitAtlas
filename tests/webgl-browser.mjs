/**
 * A browser that can draw with WebGL2. The software renderer on a hosted machine now and then gives a
 * fresh browser no context at all, which says nothing about the page under test. A new browser gets a
 * new graphics process, so try a few; when none can draw, that is still a failure and not a skip.
 */
export async function launchWithWebGL(launch, { attempts = 3, report = console.warn } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const browser = await launch();
    let ready = false;
    try {
      const page = await browser.newPage();
      ready = await page.evaluate(() => Boolean(document.createElement("canvas").getContext("webgl2")));
      await page.close();
    } catch (error) {
      await browser.close();
      throw error;
    }
    if (ready) return browser;
    await browser.close();
    report(`Browser ${attempt} of ${attempts} gave no WebGL2 context`);
  }
  throw new Error(`WebGL2 context unavailable in ${attempts} browsers: this is not a passing test`);
}
