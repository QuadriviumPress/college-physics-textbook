import { existsSync } from 'node:fs';
import { addReader } from '@quadriviumpress/eleventy-reader';
import { configureBook } from '@quadriviumpress/eleventy-tools/config.js';
import { createMarkdown } from './lib/eleventy/markdown.js';

export default function (eleventyConfig) {
  addReader(eleventyConfig, 'markdown');
  eleventyConfig.addGlobalData('chapterPdfs', existsSync('assets/pdf/chapter-01-complete.pdf'));
  eleventyConfig.addGlobalData('completePdf', existsSync('assets/pdf/complete-book.pdf'));
  eleventyConfig.addGlobalData('cacheVersion', Date.now().toString());
  for (const part of ['chtml', 'chtml.js']) {
    eleventyConfig.addPassthroughCopy({
      [`node_modules/@mathjax/mathjax-newcm-font/${part}`]: `assets/js/mathjax/fonts/mathjax-newcm-font/${part}`,
    });
  }
  // Custom markdown-it stack (math passthrough, IAL attrs, Kramdown slugs,
  // containers, deflist, footnotes). Shared with the pipeline tests.
  eleventyConfig.setLibrary('md', createMarkdown());

  return configureBook(eleventyConfig, {
    passthrough: {
      resources: 'resources',
      'summary.json': 'summary.json',
      'search_index.json': 'search_index.json', // committed copy for local dev; CI regenerates
    },
    templateFormats: ['md', 'njk'],
    markdownTemplateEngine: false, // nothing touches markdown bodies (protects math)
  });
}
