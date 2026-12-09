import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import { type PropsWithChildren } from "react";

// Web only: the root HTML of every statically rendered page (Expo Router "Root HTML"). Runs in
// Node at build time, so no browser APIs here. Sets the Lotl title, description, theme colour,
// web manifest and icons (ADR-012); the files live in mobile/public and are copied to dist.
export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>Lotl</title>
        <meta name="description" content="Lotl: speak it, keep it. Conversation, voice practice and spaced revision for language exams." />
        <meta name="theme-color" content="#B83A62" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/pwa-192.png" />
        <ScrollViewStyleReset />
        {/* Laptop screens (ADR-026, 7 Dec feedback): everything at 90 % so the layout is not oversized at
            100 % browser zoom. Phones and narrow windows are unchanged. Full-screen 3D worlds add
            the lotl-full-scale class (hooks/use-full-scale-page.ts), so their canvas fills the window
            and its pointer coordinates match the mouse. */}
        <style
          dangerouslySetInnerHTML={{
            __html: "@media (min-width: 1024px) { html:not(.lotl-full-scale) { zoom: 0.9; } }",
          }}
        />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
