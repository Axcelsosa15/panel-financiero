/** Bounded public-resource trace for the synthetic classic sweep only.
 * Drop query/fragment and never collect authorization, body or user data.
 * Failed requests are evidence on a failed boot, not a new success criterion:
 * a navigation can legitimately abort an earlier document's request. */
export function observeBootNetwork(page, origin, limit = 40) {
  let events = [];
  const publicPath = (raw) => {
    try {
      const url = new URL(raw);
      return url.origin === origin ? url.pathname : null;
    } catch { return null; }
  };
  const add = (event) => {
    events.push(event);
    if (events.length > limit) events.shift();
  };
  const relevant = (type) => ["document","script","stylesheet","font","image"].includes(type);
  page.on("requestfailed", request => {
    const path=publicPath(request.url()),type=request.resourceType();
    if(path&&relevant(type))add({ kind:"failed",path,type,error:String(request.failure()?.errorText||"unknown").slice(0,120) });
  });
  page.on("response", response => {
    const path=publicPath(response.url()),type=response.request().resourceType();
    if(path&&relevant(type))add({ kind:"response",path,type,status:response.status(),worker:response.fromServiceWorker(),mime:response.headers()["content-type"]||null });
  });
  return {clear(){events=[];},snapshot(){return events.map(event=>({...event}));}};
}
