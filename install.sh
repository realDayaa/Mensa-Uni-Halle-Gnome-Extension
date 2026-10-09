#!/bin/bash

# Installation script for Mensa GNOME Extension

EXTENSION_DIR="$HOME/.local/share/gnome-shell/extensions/mensa@dayaa.de"

echo "Installing Mensa Extension..."

# Create extension directory if it doesn't exist
mkdir -p "$EXTENSION_DIR"

# Copy files
cp extension.js "$EXTENSION_DIR/"
cp parser.js "$EXTENSION_DIR/"
cp prefs.js "$EXTENSION_DIR/"
cp metadata.json "$EXTENSION_DIR/"
cp stylesheet.css "$EXTENSION_DIR/"
mkdir -p "$EXTENSION_DIR/icons"
cp -r icons/* "$EXTENSION_DIR/icons/"

# Copy and compile schema
mkdir -p "$EXTENSION_DIR/schemas"
cp schemas/org.gnome.shell.extensions.mensa.gschema.xml "$EXTENSION_DIR/schemas/"

# Compile the schema
cd "$EXTENSION_DIR"
glib-compile-schemas schemas/

echo "Extension files copied to $EXTENSION_DIR"
echo ""
echo "To enable the extension:"
echo "1. Press Alt+F2 and type 'r' to restart GNOME Shell (X11 only)"
echo "2. Or log out and log back in (Wayland)"
echo "3. Open Extensions app and enable 'Mensa Uni Halle'"
echo ""
echo "Alternatively, use the command line:"
echo "gnome-extensions enable mensa@dayaa.de"
