# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite + TypeScript + Tailwind CSS v4 + shadcn/ui + React Router (`apps/web/`), backed by FastAPI (`apps/api/`) and deployed as a static site (Render Static Site in production).

## Users

- **Primary users:** Software engineers, technical writers, and engineering leaders who want deeply researched, well-structured technical articles on a chosen topic—or who want to browse and read published technical articles from the community.
- **Usage context:** Focused reading and technical publishing workflows across desktop, tablet, and mobile viewports.

## Product Purpose

ArticleDesk turns a technical idea into a researched, citation-verified, editorial-reviewed, illustrated technical article. After capturing an initial topic on the homepage, the workflow handles safety and scope checks, optional one-round clarification/confirmation, background generation via LangGraph + Inngest, and delivers a clean publication page.

## Positioning

ArticleDesk is a focused technical publishing pipeline, **not a conversational chatbot**. Once a topic is finalized, there is no chat history, no ongoing assistant conversation, and no iterative edit composer—only transparent stage progress and a distraction-free publication reader.

## Operating Context

- **Routes:** `/` (Homepage), `/gallery` (Public gallery), `/runs/:runId` (Run interaction & SSE progress), `/articles/:articleId` (Final article reader), `/my-generations` (Signed-in user history), and `*` (404 Not Found).
- **Authentication:** Optional Google Identity Services sign-in via modal dialog (no dedicated `/auth` page). Anonymous visitors can generate 1 article privately and claim it upon Google sign-in before publishing to the public gallery.
- **Security & State:** Double-submit CSRF cookie (`blog_csrf` + `X-CSRF-Token`), HttpOnly session/anonymous cookies, sanitized Markdown (`react-markdown` + `remark-gfm` + `rehype-sanitize`), and strict owner/public authorization.

## Capabilities and Constraints

- Hardcoded frontend pool of 12–20 diverse technical topics; homepage displays 4 distinct random topics on mount with zero backend dependency.
- Run page strictly enforces the 10-status product state machine (`queued`, `running`, `awaiting_input`, `paused`, `completed`, `failed`, `blocked`, `invalid`, `cancelled`, `expired`).
- Article reader renders safe Markdown, responsive generated images via `/articles/{run_id}/assets/{filename}`, horizontally scrollable code blocks, and a Sources section.
- Zero provider secrets or stack traces exposed to browser UI.
- Responsive across mobile (~375px), tablet (~768px), and desktop (~1280px+) with WCAG AA contrast and keyboard accessibility.

## Brand Commitments

- **Product name:** ArticleDesk.
- **Visual direction:** Calm, editorial research-publication aesthetic (generous whitespace, crisp typography hierarchy, comfortable reading measure, restrained color). Must never copy proprietary fonts, artwork, or logos from any third party.
- **Typography:** High-contrast editorial typography (self-hosted or Google Fonts) paired with clean UI sans and monospace for code blocks.

## Product Principles

1. **Publication over conversation:** Treat the generated output as a finished technical article, never a chat transcript.
2. **Clarity before generation:** Disambiguate vague topics upfront in a single focused card; remove all input controls permanently once the topic is locked.
3. **Calm precision:** Progress, errors, and controls stay restrained, honest, and actionable without technical noise or visual clutter.
4. **Earned trust:** Citation sources, safe sanitization, and clear ownership/visibility controls make private drafting and public publishing transparent.
