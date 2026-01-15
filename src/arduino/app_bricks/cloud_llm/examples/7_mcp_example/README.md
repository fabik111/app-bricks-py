# MCP Example

This example provides an MCP server example and a MCP client example based on the CloudLLM brick.

## How to run the example

### 1. Build the server 
1. Enter the folder `mcp_server` 
2. build the image giving it a name `docker build -t {image_name} .`

### 2. Run the server
1. Enter the command passing the image name and naming the container `docker run -d -p 8000:8000 {image_name} --name {container_name}`

### 3. Run the client
1. Enter the folder `client` 
2. Edit the file `7_mcp_calling.py` entering the API key of the backed LLM
3. Run the client `python 7_mcp_calling.py`