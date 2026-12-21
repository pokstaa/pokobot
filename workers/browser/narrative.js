importScripts("./agent-runtime.js");
self.onmessage=e=>{const data=e.data||{};data.role="narrative";self.__agentMessage({data});};
