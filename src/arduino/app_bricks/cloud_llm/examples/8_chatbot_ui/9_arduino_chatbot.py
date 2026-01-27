# SPDX-FileCopyrightText: Copyright (C) ARDUINO SRL (http://www.arduino.cc)
#
# SPDX-License-Identifier: MPL-2.0

from arduino.app_bricks.cloud_llm import CloudLLM, CloudModelProvider
from arduino.app_bricks.streamlit_ui import st
from components import chat_input_footer, header, homepage_hello, homepage_title

st.set_page_config(
    page_title="Arduino AI Chatbot",
    layout="wide",
)

st.session_state.initial_prompt = ""



st.markdown(
    """
<style>
.st-key-main-container {
    background-color: #ECF1F1;
}


.st-key-btns-container {
    width: 100%;
  
}

.st-key-info-text {
    color: #5D6A6B;
    font-size: 12px;
    font-weight: 400;
    font-line-height: 160%;}

.st-key-btns-container div[data-testid="stButton"] > button {
    background-color: #FFFFFF !important;
    border: 0.91px solid #C9D2D2 !important;
    width: 206px !important;
    height: 126px !important;
    font-size: 14px !important;
    font-weight: 400 !important;
    font-family: 'Open Sans', sans-serif !important;
    color: #2C353A !important;
    padding: 0 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
}


</style>
""",
    unsafe_allow_html=True,
)

with st.spinner("Wait for the AI", show_time=True):
    if st.session_state.get("llmClient") is None:
        st.session_state.llmClient = CloudLLM(
            model="qwen2.5:7b",
            model_provider=CloudModelProvider.OPENAI,
            base_url='http://localhost:11434/v1',
            api_key="xxxx",  # Replace with your actual API key
            verbose=True,
        )

st.session_state.llmClient.clear_memory()

with st.container(horizontal_alignment="center", vertical_alignment="center"):
    #st.arduino_header("Arduino AI Assistant")
    with st.container(width=1279, height="content", horizontal_alignment="left", vertical_alignment="center"):
        header()
    home = st.container(key="main-container", width=1279, height=694, horizontal_alignment="center", vertical_alignment="center")


    with home:
        with st.container(width=860, height=598, horizontal_alignment="center", vertical_alignment="center", border=False):
            homepage_hello()
            homepage_title()
            promptsButtons = st.container(key="btns-container", horizontal=True, horizontal_alignment="distribute", gap=None)
            with promptsButtons:
                if st.button("What's so special about VentUNO Q?", key="b1"):
                    st.session_state.initial_prompt = "What's so special about VentUNO Q?"
                    st.switch_page("pages/chat.py")
        
                if st.button("How can I build an LLM chat like you?", key="b2"):
                    st.session_state.initial_prompt = "How can I build an LLM chat like you?"
                    st.switch_page("pages/chat.py")
        
                if st.button("Tell me a funny joke", key="b3"):
                    st.session_state.initial_prompt = "Tell me a funny joke"
                    st.switch_page("pages/chat.py")

                if st.button("Why is the sky blue?", key="b4"):
                    st.session_state.initial_prompt = "Why is the sky blue?"
                    st.switch_page("pages/chat.py")

            if prompt := st.chat_input("Type your message here..."):
                st.session_state.initial_prompt = prompt
                st.switch_page("pages/chat.py")
            chat_input_footer()