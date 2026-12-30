// site.js — site metadata for Nunjucks templates (title, description, repository URL).
import { book } from '@quadriviumpress/eleventy-tools/book.js';

export default {
  title: 'General Physics',
  tagline: 'An Open Textbook',
  description:
    'This introductory, algebra-based, college physics book is grounded with ' +
    'real-world examples, illustrations, and explanations to help students ' +
    'grasp key, fundamental physics concepts.',
  author: 'OpenStax',
  url: book.origin,
  // GitHub repository URL for footer links and metadata.
  repositoryUrl: book.repositoryUrl,
};
