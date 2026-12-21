importScripts("./agent-runtime.js");
self.onmessage=e=>{const data=e.data||{};data.role="risk";self.__agentMessage({data});};
