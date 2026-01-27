# SPDX-FileCopyrightText: Copyright (C) ARDUINO SRL (http://www.arduino.cc)
#
# SPDX-License-Identifier: MPL-2.0


from arduino.app_bricks.streamlit_ui import st
from components import chat_input_footer, header

st.set_page_config(
    page_title="Arduino AI Chatbot",
    layout="wide",
)

if "messages" not in st.session_state:
    st.session_state.messages = []

st.markdown(
    """
<style>
.st-key-main-container {
    background-color: #ECF1F1;
}


.st-key-btns-container {
    width: 100%;
  
}


.st-key-btns-container div[data-testid="stButton"] > button {
    background-color: #FFFFFF !important;
    border: 0.91px solid #C9D2D2 !important;
    width: 206px !important;
    height: 165px !important;
    font-size: 14px !important;
    font-weight: 400 !important;
    font-family: 'Open Sans', sans-serif !important;
    color: #2C353A !important;
    padding: 0 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
}

.st-key-reset-chat-button {
    width: 102px  !important;
    height: 35px  !important;
    border-radius: 8px  !important;
    background-color: #008184  !important;
    color: white  !important;
    font-size: 12px  !important;
    font-weight: 600  !important;
    font-family: 'Open Sans', sans-serif !important;
}

.st-key-reset-chat-button div[data-testid="stButton"] > button {
    width: 102px  !important;
    height: 35px  !important;
    border-radius: 8px  !important;
    background-color: #008184  !important;
    color: white  !important;
    font-size: 12px  !important;
    font-weight: 600  !important;
    font-family: 'Open Sans', sans-serif !important;
}

.st-key-reset-chat-button div[data-testid="stMarkdownContainer"] > p {
    color: white  !important;
    font-size: 12px  !important;
    font-weight: 600  !important;
    font-family: 'Open Sans', sans-serif !important;
}


</style>
""",
    unsafe_allow_html=True,
)

with st.container(horizontal_alignment="center", vertical_alignment="center"):
    #st.arduino_header("Arduino AI Assistant")
    with st.container(horizontal=True, width=1279, height="content", horizontal_alignment="distribute", vertical_alignment="center"):
        header()
        if st.button("Reset Chat", key="reset-chat-button"):
            st.session_state.llmClient.clear_memory()
            st.session_state.messages = []
            if st.session_state.get("initial_prompt") is None:
                st.session_state.initial_prompt = ""
            st.switch_page("9_arduino_chatbot.py")
            
    
    home = st.container(key="main-container", width=1279, height=694, horizontal_alignment="center", vertical_alignment="center")


    with home:
        with st.container(width=860, height=598, horizontal_alignment="center", vertical_alignment="center", border=False):
            chat = st.container()

            @st.fragment
            def render_chat():
                
                
                def handle_new_prompt(prompt: str):
                    st.session_state.messages.append({"role": "user", "content": prompt})
                    with chat.chat_message("user", width="content"):
                        st.markdown(prompt, width="content")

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

                if st.session_state.get("initial_prompt") is not None and st.session_state.initial_prompt != "":
                    prompt = st.session_state.initial_prompt
                    st.session_state.initial_prompt = ""
                    handle_new_prompt(prompt)
                    
                if prompt := st.chat_input("Type your message here..."):
                    handle_new_prompt(prompt)
                chat_input_footer()
            render_chat()    