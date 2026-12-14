export async function onRequest() {
  return new Response('google-site-verification: google3ac54add15ecdea8.html\n', {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
