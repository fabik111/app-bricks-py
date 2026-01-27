# SPDX-FileCopyrightText: Copyright (C) ARDUINO SRL (http://www.arduino.cc)
#
# SPDX-License-Identifier: MPL-2.0

from arduino.app_bricks.streamlit_ui import st
import os

def chat_input_footer():
    html = f"""
    <div style='display: flex; width:100%; justify-content: center; align-items: center; color: var(--text-accent, #5D6A6B);  font-size: 12px;
        font-style: normal; font-weight: 400; line-height: 160%; letter-spacing: 1%; text-align:center;'>
            Responses are generated from pre-existing knowledge. No live web access.

    </div>
    """
    return st.markdown(html, unsafe_allow_html=True)

def homepage_title():
    html = f"""
    <div style='display: flex; width:100%; align-items: left; color: var(--text-accent, #2C353A);  font-size: 28px;
        font-style: normal; font-weight: 700; line-height: 140%; letter-spacing: 1%; text-align:left; margin-bottom: 30px;'>
            What's on your mind?

    </div>
    """
    return st.markdown(html, unsafe_allow_html=True)

def homepage_hello():
    svg_path = os.path.join(os.path.dirname(__file__), "assets", "ai.svg")
    svg_path = os.path.abspath(svg_path)
    try:
        with open(svg_path, "r", encoding="utf-8") as f:
            svg_icon = f.read()
    except Exception as e:
        svg_icon = f"<span style='color:red'>Logo not found: {e}</span>"
    
    
    html = f"""
        <div style='display: flex; width:100%; align-items: left; align-self: stretch;'>
            <div style='display: flex; width: 48px; height: 48px; padding: 13.5px 1.5px; justify-content: center;
            align-items: center; aspect-ratio: 1/1;'>
                <div style="width:45px; height:45px; flex-shrink:0; display:flex; align-items:left;
                justify-content:center;">{svg_icon}</div>
            </div>
            <span style='color: var(--text-accent, #5D6A6B); font-size: 20px;
            font-style: bold; font-weight: 700; line-height: 140%; letter-spacing: 1%;'>
                Hi there!
            </span>
        </div>
    """
    return st.markdown(html, unsafe_allow_html=True)

def header():
    svg_path = os.path.join(os.path.dirname(__file__), "assets", "RGB-Arduino-Logo-Color-Inline-Loop.svg")
    svg_path = os.path.abspath(svg_path)
    try:
        with open(svg_path, "r", encoding="utf-8") as f:
            svg_icon = f.read()
    except Exception as e:
        svg_icon = f"<span style='color:red'>Logo not found: {e}</span>"
    
    
    html = f"""
        <div style='display: flex; width:100%; align-items: center; align-self: stretch;'>
            <div style='display: flex; width: 48px; height: 48px; padding: 13.5px 1.5px; justify-content: center;
            align-items: center; aspect-ratio: 1/1;'>
                <div style="width:45px; height:21px; flex-shrink:0; display:flex; align-items:center;
                justify-content:center;">{svg_icon}</div>
            </div>
            <span style='padding-left: 10px;color: var(--text-accent, #5D6A6B); font-family: "Roboto Mono", monospace; font-size: 20px;
            font-style: normal; font-weight: 700; line-height: 170%; letter-spacing: 12%;'>
                AI Assistant
            </span>
        </div>
    """
    return st.markdown(html, unsafe_allow_html=True)