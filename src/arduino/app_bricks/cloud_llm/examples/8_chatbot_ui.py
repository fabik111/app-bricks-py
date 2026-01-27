# SPDX-FileCopyrightText: Copyright (C) ARDUINO SRL (http://www.arduino.cc)
#
# SPDX-License-Identifier: MPL-2.0

#from langchain_openai.chat_models import ChatOpenAI
from arduino.app_bricks.cloud_llm import CloudLLM, CloudModelProvider
from arduino.app_bricks.streamlit_ui import st

st.arduino_header("Arduino AI Assistant")

with st.spinner("Wait for the AI", show_time=True):
    if st.session_state.get("llmClient") is None:
        st.session_state.llmClient = CloudLLM(
            model="qwen2.5:7b",
            model_provider=CloudModelProvider.OPENAI,
            base_url='http://localhost:11434/v1',
            api_key="xxxx",  # Replace with your actual API key
            verbose=True,
        )

if "messages" not in st.session_state:
    st.session_state.messages = []

st.session_state.input_inserted = False

colMain = st.columns(1)[0]

chat = colMain.container()

for message in st.session_state.messages:
    with chat.chat_message(message["role"]):
        st.markdown(message["content"])

flex = colMain.container(horizontal=True, horizontal_alignment="right")
if prompt := flex.chat_input("What is up?"):
    st.session_state.input_inserted = True
    st.session_state.messages.append({"role": "user", "content": prompt})
    with chat.chat_message("user"):
        st.markdown(prompt)

    with chat.chat_message("assistant"):
        with st.spinner("Thinking..."):
            prompt = st.session_state.messages[-1]["content"]
            stream = st.session_state.llmClient.chat_stream(
            prompt
            )
            
            first_element = None
            for first_element in stream:
                break

        def stream_with_first():
            if first_element is not None:
                yield first_element
            for element in stream:
                yield element
        
        response = st.write_stream(stream_with_first())
    st.session_state.messages.append({"role": "assistant", "content": response})

if flex.button("", icon=":material/pause:", disabled=st.session_state.input_inserted):
        st.session_state.llmClient.stop_stream()
