importScripts("./agent-runtime.js");
self.onmessage=e=>{const data=e.data||{};data.role="chart";self.__agentMessage({data});};
