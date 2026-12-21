importScripts("./agent-runtime.js");
self.onmessage=e=>{const data=e.data||{};data.role="crypto";self.__agentMessage({data});};
