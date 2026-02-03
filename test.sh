#!/bin/bash

echo "Testing Astro SSR Architecture"
echo "==============================="

# Test 1: Static page (should be cached)
echo -e "\n1. Testing static page (/)..."
curl -s http://localhost:3000/ -I | grep -i x-cache || true

# Test 2: Blog post (dynamic)
echo -e "\n2. Testing dynamic page (/blog/post-1)..."
curl -s http://localhost:3000/blog/post-1 -I | grep -i x-cache || true

# Test 3: Same blog post again (should be cached)
echo -e "\n3. Testing same page again (should be cached)..."
sleep 1
curl -s http://localhost:3000/blog/post-1 -I | grep -i x-cache || true

# Test 4: Different blog post
echo -e "\n4. Testing different post (/blog/post-2)..."
curl -s http://localhost:3000/blog/post-2 -I | grep -i x-cache || true

echo -e "\n✓ Tests complete"
