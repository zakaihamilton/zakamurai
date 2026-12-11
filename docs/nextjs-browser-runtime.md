# Next.js functions in browser preview

Zakamurai starts almostnode's `NextDevServer` for Next.js projects. The preview server dispatches
compatible function requests from the isolated preview to that runtime:

- **Pages Router API Routes** in `pages/api/**` use a lightweight `req` / `res` implementation.
- **App Router Route Handlers** in `app/**/route.ts` use Web `Request` / `Response` objects and
  receive resolved route params.
- Request methods, query strings, headers, and JSON request bodies are passed to the handler.
  Streaming responses are supported by almostnode's service-worker bridge.

This is a browser preview implementation, not a deployed Node.js or Vercel Functions runtime.
Function code executes in the browser runtime, so `process.env` is not a private secret store. Do
not put credentials in project files or use this preview for production data access. App Router
pages and layouts that can execute in a browser are rendered in the preview. This does not implement
React Server Components or Next.js's RSC pipeline: async Server Components, server-only modules,
Server Actions, and native Node.js modules are not available.

Pages Router API request bodies currently need to be JSON because almostnode's request shim parses
them as JSON. The Pages Router `req` / `res` objects are lightweight shims rather than complete
Node.js HTTP objects. Function compatibility depends on the APIs and packages each handler uses.

The PR staging domains host the Zakamurai IDE and its isolated preview surface. They do not deploy
the user's Next.js function code as a public serverless backend.
