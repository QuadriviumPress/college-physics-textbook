#!/usr/bin/env node
/**
 * Parallel PDF Generation Script for Physics Book
 *
 * Optimized version that generates PDFs in parallel with smart ordering:
 * 1. Individual sections (fastest, parallel)
 * 2. Chapter intros (fast, parallel)
 * 3. Combined chapter PDFs (qpdf, in summary order)
 */

import fs from 'fs';
import { execFileSync } from 'node:child_process';
import path, { dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

class ParallelPDFGenerator {
  constructor(options = {}) {
    this.baseDir = path.resolve(__dirname, '..');
    this.outputDir = path.join(this.baseDir, 'pdf-output');
    this.baseUrl =
      options.baseUrl ||
      process.env.BOOK_PDF_URL ||
      'http://localhost:4000/college-physics-textbook';
    this.maxConcurrency = options.maxConcurrency || 4; // Number of parallel browsers

    this.viewport = { width: 1200, height: 800 };
    this.pdfOptions = {
      format: 'Letter',
      printBackground: true,
      margin: {
        top: '0.75in',
        bottom: '0.75in',
        left: '0.75in',
        right: '0.75in',
      },
      displayHeaderFooter: true,
      headerTemplate: `
        <div style="font-size: 10px; width: 100%; text-align: center; color: #666;">
          <span class="title"></span>
        </div>
      `,
      footerTemplate: `
        <div style="font-size: 10px; width: 100%; text-align: center; color: #666;">
          Page <span class="pageNumber"></span> of <span class="totalPages"></span>
        </div>
      `,
    };
    this.mathJaxWaitTime = 2000;
    this.additionalWait = 1000;

    this.stats = {
      sections: { success: 0, failed: 0 },
      intros: { success: 0, failed: 0 },
      combined: { success: 0, failed: 0 },
    };
  }

  loadBookStructure() {
    const summaryPath = path.join(this.baseDir, 'summary.json');
    if (!fs.existsSync(summaryPath)) {
      throw new Error('summary.json not found. Please run parse-summary.js first.');
    }
    return JSON.parse(fs.readFileSync(summaryPath, 'utf-8'));
  }

  fileToUrl(filePath) {
    const urlPath = filePath.replace(/\.md$/, '.html');
    return `${this.baseUrl}/${urlPath}`;
  }

  async checkServer(retries = 5, delay = 2000) {
    for (let i = 0; i < retries; i++) {
      try {
        const response = await fetch(this.baseUrl);
        if (response.ok || response.status === 404) {
          return true;
        }
      } catch (_e) {
        // Ignore and retry
      }
      console.log(`  Server not ready, retrying in ${delay / 1000}s... (${i + 1}/${retries})`);
      await new Promise(res => setTimeout(res, delay));
    }
    return false;
  }

  async waitForMathJax(page) {
    try {
      await page.waitForFunction(
        () => {
          if (typeof MathJax !== 'undefined') {
            if (MathJax.startup) {
              return MathJax.startup.promise !== undefined;
            }
          }
          return true;
        },
        { timeout: 10000 }
      );

      const hasMath = await page.evaluate(() => {
        return document.querySelectorAll('mjx-container, .MathJax, .mjx-chtml').length > 0;
      });

      if (hasMath) {
        await page.waitForSelector('mjx-container, .MathJax, .mjx-chtml', { timeout: 5000 });
        await page.waitForTimeout(500);
      }
    } catch (_e) {
      await page.waitForTimeout(this.mathJaxWaitTime);
    }
  }

  async preparePage(page) {
    await page.evaluate(() => {
      // Hide navigation elements
      const elementsToHide = [
        '.book-summary',
        '.navigation',
        '.toggle-summary',
        '.dark-mode-toggle',
        '.pdf-download-btn',
        'nav',
      ];
      elementsToHide.forEach(selector => {
        document.querySelectorAll(selector).forEach(el => {
          el.style.display = 'none';
        });
      });

      // Expand main content
      const main = document.querySelector('main, .book-body');
      if (main) {
        main.style.marginLeft = '0';
        main.style.width = '100%';
      }
    });
  }

  async generateSinglePdf(browser, url, outputPath, title, type) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setViewportSize(this.viewport);

    try {
      const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
      if (!response?.ok()) throw new Error(`Failed to load ${url}`);
      await this.preparePage(page);
      await this.waitForMathJax(page);
      await page.waitForTimeout(this.additionalWait);

      await page.pdf({
        ...this.pdfOptions,
        path: outputPath,
      });

      this.stats[type].success++;
      return { success: true, title };
    } catch (e) {
      this.stats[type].failed++;
      return { success: false, title, error: e.message };
    } finally {
      await context.close();
    }
  }

  // Assemble exactly the printed sections in summary order. Re-rendering their
  // HTML dropped styles and could silently omit a section after a navigation error.
  generateCombinedPdf(chapter) {
    const stem = path.join(
      this.outputDir,
      `chapter-${String(chapter.chapterNumber).padStart(2, '0')}`
    );
    const inputs = [
      `${stem}-intro.pdf`,
      ...chapter.sections.map(
        s => `${stem}-section-${String(s.sectionNumber).padStart(2, '0')}.pdf`
      ),
    ];
    const output = `${stem}-complete.pdf`;
    execFileSync('qpdf', ['--empty', '--pages', ...inputs, '--', output]);
    this.stats.combined.success++;
  }

  async runParallel(tasks, maxConcurrency, label) {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`${label} (${tasks.length} items, ${maxConcurrency} parallel)`);
    console.log('='.repeat(60));

    const results = [];
    const startTime = Date.now();

    for (let i = 0; i < tasks.length; i += maxConcurrency) {
      const batch = tasks.slice(i, i + maxConcurrency);
      const batchNum = Math.floor(i / maxConcurrency) + 1;
      const totalBatches = Math.ceil(tasks.length / maxConcurrency);

      console.log(`\nBatch ${batchNum}/${totalBatches} (${batch.length} items)...`);

      const batchResults = await Promise.all(batch.map(task => task()));
      results.push(...batchResults);

      const completed = Math.min(i + maxConcurrency, tasks.length);
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      console.log(`Completed ${completed}/${tasks.length} in ${elapsed}s`);
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    const successful = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;

    console.log(`\n✓ ${label} Complete: ${successful} succeeded, ${failed} failed in ${duration}s`);

    return results;
  }

  async run() {
    console.log('\n📄 Parallel PDF Generator\n');

    // Ensure output directory exists
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }

    // Check server
    console.log(`Checking server at ${this.baseUrl}...`);
    if (!(await this.checkServer())) {
      console.error('\nError: Server not running!');
      console.error('Please start: npm run serve');
      return false;
    }
    console.log('✓ Server is running');

    // Load chapters
    const chapters = this.loadBookStructure();
    console.log(`✓ Loaded ${chapters.length} chapters`);

    // Launch browsers
    console.log(`\nLaunching ${this.maxConcurrency} browser instances...`);
    const browsers = await Promise.all(
      Array(this.maxConcurrency)
        .fill(null)
        .map(() => chromium.launch({ headless: true }))
    );
    console.log('✓ Browsers ready');

    try {
      // PHASE 1: Generate individual sections (fastest)
      const sectionTasks = [];
      for (const chapter of chapters) {
        const chapterNum = String(chapter.chapterNumber).padStart(2, '0');
        for (const section of chapter.sections) {
          const sectionUrl = this.fileToUrl(section.sectionFile);
          const outputPath = path.join(
            this.outputDir,
            `chapter-${chapterNum}-section-${String(section.sectionNumber).padStart(2, '0')}.pdf`
          );
          const browserIndex = sectionTasks.length % browsers.length;
          sectionTasks.push(() =>
            this.generateSinglePdf(
              browsers[browserIndex],
              sectionUrl,
              outputPath,
              `Ch${chapter.chapterNumber}.${section.sectionNumber}: ${section.sectionTitle}`,
              'sections'
            )
          );
        }
      }

      await this.runParallel(sectionTasks, this.maxConcurrency, 'PHASE 1: Section PDFs');

      // PHASE 2: Generate chapter intros (fast)
      const introTasks = [];
      for (const chapter of chapters) {
        const chapterNum = String(chapter.chapterNumber).padStart(2, '0');
        const chapterUrl = this.fileToUrl(chapter.chapterFile);
        const outputPath = path.join(this.outputDir, `chapter-${chapterNum}-intro.pdf`);
        const browserIndex = introTasks.length % browsers.length;
        introTasks.push(() =>
          this.generateSinglePdf(
            browsers[browserIndex],
            chapterUrl,
            outputPath,
            `Ch${chapter.chapterNumber}: ${chapter.chapterTitle}`,
            'intros'
          )
        );
      }

      await this.runParallel(introTasks, this.maxConcurrency, 'PHASE 2: Chapter Intro PDFs');

      // Never include a stale PDF from an earlier build after a render failure.
      if (this.stats.sections.failed || this.stats.intros.failed) return false;
      for (const chapter of chapters) this.generateCombinedPdf(chapter);

      // Print summary
      console.log(`\n${'='.repeat(60)}`);
      console.log('FINAL SUMMARY');
      console.log('='.repeat(60));
      console.log(
        `Sections:   ${this.stats.sections.success} succeeded, ${this.stats.sections.failed} failed`
      );
      console.log(
        `Intros:     ${this.stats.intros.success} succeeded, ${this.stats.intros.failed} failed`
      );
      console.log(
        `Combined:   ${this.stats.combined.success} succeeded, ${this.stats.combined.failed} failed`
      );

      const total =
        this.stats.sections.success + this.stats.intros.success + this.stats.combined.success;
      const totalFailed =
        this.stats.sections.failed + this.stats.intros.failed + this.stats.combined.failed;
      console.log(`TOTAL:      ${total} succeeded, ${totalFailed} failed`);
      console.log(`${'='.repeat(60)}\n`);

      return totalFailed === 0;
    } finally {
      console.log('Closing browsers...');
      await Promise.all(browsers.map(b => b.close()));
      console.log('✓ Done!\n');
    }
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  const generator = new ParallelPDFGenerator({
    maxConcurrency: parseInt(process.env.MAX_CONCURRENCY) || 4,
  });

  generator.run().then(success => {
    process.exit(success ? 0 : 1);
  });
}

export default ParallelPDFGenerator;
