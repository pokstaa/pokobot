importScripts("./agent-runtime.js");
self.onmessage=e=>{const data=e.data||{};data.role="wallet";self.__agentMessage({data});};
