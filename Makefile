# Copy the dashboard (source of truth: obolos.md) into the Obsidian vault
install:
	@./install.sh
.PHONY: install

# Screenshot the dashboard at phone width against the real data (light + dark)
preview:
	@test/screenshot.sh preview-light 2200 --theme light
	@test/screenshot.sh preview-dark 2200 --theme dark
.PHONY: preview

# Validate the expense files in the vault
check:
	@python3 scripts/check_data.py
.PHONY: check
