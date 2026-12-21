importScripts("./agent-runtime.js");
self.onmessage=e=>{const data=e.data||{};data.role="risk-replica";self.__agentMessage({data});};
