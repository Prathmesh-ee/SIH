from fpdf import FPDF
import os

pdf = FPDF()
pdf.add_page()
pdf.set_font("Arial", size=12)

text = """
Maharashtra State Pollution Control Board - Circular 2023

This circular outlines the essential environmental regulations for setting up large manufacturing plants in the state of Maharashtra. It is mandatory for all large-scale industrial units to obtain an Environmental Clearance from the MoEFCC before initiating any construction or site preparation activities. 

To ensure compliance with local effluent standards, manufacturing facilities must treat all wastewater to meet standard pH levels (between 6.5 and 8.5) before discharge. The discharge of untreated industrial effluent into municipal sewers or local water bodies is strictly prohibited. 

An Environmental Impact Assessment (EIA) Report must be submitted along with a detailed Site Plan covering topographical mapping and site boundary drawings. Failure to provide these documents will result in the immediate rejection of the Environmental Clearance application.
"""

for line in text.split('\n'):
    pdf.cell(200, 10, txt=line, ln=True, align='L')

output_path = os.path.join(os.path.dirname(__file__), "regulatory-agent", "maharashtra_pollution_guidelines_2023.pdf")
pdf.output(output_path)
print(f"Dummy PDF generated at {output_path}")
