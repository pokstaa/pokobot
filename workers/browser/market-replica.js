importScripts("./agent-runtime.js");
self.onmessage=e=>{const data=e.data||{};data.role="market-replica";self.__agentMessage({data});};
