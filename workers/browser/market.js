importScripts("./agent-runtime.js");
self.onmessage=e=>{const data=e.data||{};data.role="market";self.__agentMessage({data});};
