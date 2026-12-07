export function onRequest({ request, env }) {
  if (!env.QUIZ_API) {
    return Response.json({ error: "Service-Binding QUIZ_API im Pages-Projekt setzen und erneut deployen." }, { status: 503 });
  }
  return env.QUIZ_API.fetch(request);
}
