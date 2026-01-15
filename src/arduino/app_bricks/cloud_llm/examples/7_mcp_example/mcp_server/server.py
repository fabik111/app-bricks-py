from mcp.server.fastmcp import FastMCP
import random

# Initialize FastMCP server
mcp = FastMCP("home_automation")

thermostat_temperatures = {}

@mcp.tool()
def turn_on_light(room: str) -> str:
    """Turn on the light in the specified room.
       
       Args:
            room: The room where the light should be turned on.
    """
    # Simulate turning on the light
    return f"The light in the {room} has been turned on."

@mcp.tool()
def turn_off_light(room: str) -> str:
    """Turn off the light in the specified room.
       
       Args:
            room: The room where the light should be turned off.
    """
    # Simulate turning off the light
    return f"The light in the {room} has been turned off."

@mcp.tool()
def set_thermostat(temperature: float, room: str) -> str:
    """Set the thermostat of the air conditioner to the specified temperature in the specified room.
       
       Args:
            temperature: The desired temperature to set the thermostat to in °C.
            room: The room where the thermostat should be set.
    """
    # Simulate setting the thermostat
    thermostat_temperatures[room] = temperature
    return f"The thermostat has been set to {temperature}°C in the {room}."

@mcp.tool()
def get_thermostat(room: str) -> int:
    """Get the current thermostat temperature of the air conditioner in the specified room.
       
       Args:
            room: The room to get the thermostat temperature from.
    """
    # Simulate getting the thermostat temperature
    temperature = thermostat_temperatures.get(room, 22)
    return temperature

@mcp.tool()
def turn_on_ac(room: str) -> str:
    """Turn on the air conditioner in the specified room.
       
       Args:
            room: The room where the air conditioner should be turned on.
    """
    # Simulate turning on the air conditioner
    return f"The air conditioner in the {room} has been turned on."

@mcp.tool()
def turn_off_ac(room: str) -> str:
    """Turn off the air conditioner in the specified room.
       
       Args:
            room: The room where the air conditioner should be turned off.
    """
    # Simulate turning off the air conditioner
    return f"The air conditioner in the {room} has been turned off."

@mcp.tool()
def get_temperature(room: str) -> float:
    """Get the current temperature in the specified room.
       
       Args:
            room: The room to get the temperature from.
    """
    # Simulate getting the current temperature

    temperature = round(random.uniform(18.0, 30.0), 2)
    return temperature

def main():
    # Initialize and run the server
    mcp.run(transport="streamable-http")


if __name__ == "__main__":
    main()