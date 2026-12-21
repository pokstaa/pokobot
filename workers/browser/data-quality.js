importScripts("./agent-runtime.js");
self.onmessage=e=>{const data=e.data||{};data.role="data-quality";self.__agentMessage({data});};
