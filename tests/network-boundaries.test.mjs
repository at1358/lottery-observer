import test from 'node:test';
import assert from 'node:assert/strict';
import {checkNetworkBoundaries,checkNetworkSources} from '../scripts/check-network-boundaries.mjs';
test('all business egress is centralized; static checks reject raw fetch, WebSocket and HTTP aliases',()=>{
 assert.deepEqual(checkNetworkBoundaries(),[]);
 for(const source of ["fetch(url)","globalThis.fetch(url)","new WebSocket(url)","new globalThis.WebSocket(url)","import {request as send} from 'node:https';send(url)","https.request(url)"])assert.ok(checkNetworkSources({'lib/business.ts':source}).length>0,source);
});
