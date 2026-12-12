-- Web destinations are independent of links to MindSpace documents.
ALTER TABLE diagram_nodes ADD COLUMN web_url VARCHAR(2048) NULL;
