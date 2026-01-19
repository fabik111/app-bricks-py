from mcp.server.fastmcp import FastMCP
import random

# Initialize FastMCP server
mcp = FastMCP("home_automation")

acStatuses = {}

@mcp.tool()
def light_control(state: bool, room: str) -> str:
    """Control the light in the specified room.
       
       Args:
            state: True to turn on the light, False to turn off.
            room: The room where the light should be controlled.
    """
    action = "turned on" if state else "turned off"
    return f"The light in the {room} has been {action}."

@mcp.tool()
def air_conditioner_control(state: bool, temperature: float, room: str) -> str:
    """Control the air conditioner in the specified room.
       
       Args:
            state: True to turn on the air conditioner, False to turn off.
            temperature: The desired temperature to set the air conditioner to in °C.
            room: The room where the air conditioner should be controlled.
    """
    acStatuses[room] = (state)
    if state:
        return f"The air conditioner in the {room} has been turned on and set to {temperature}°C."
    else:
        return f"The air conditioner in the {room} has been turned off."
    
@mcp.tool()
def get_room_temperature(room: str) -> int:
    """Get the current temperature of the specified room.
       
       Args:
            room: The room to get the temperature from.
    """
    # Simulate getting the room temperature
    temperature = random.randint(18, 30)
    return temperature

@mcp.tool()
def get_ac_status(room: str) -> str:
    """Get the current status of the air conditioner in the specified room.
       
       Args:
            room: The room to get the air conditioner status from.
    """
    status = acStatuses.get(room, False)
    return "on" if status else "off"


def main():
    # Initialize and run the server
    mcp.run(transport="streamable-http")


if __name__ == "__main__":
    main()